using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandAuthKeyBehavior<TRequest, TResponse>(
    IAuthKeyAccessor authKeyAccessor,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    UserManager<ApplicationUser> userManager,
    TimeProvider timeProvider)
    : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    public static readonly TimeSpan EmailThrottle = TimeSpan.FromHours(1);

    private const string EmailSentMarker = "\"emailSent\":true";

    public async Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (!Requires(command))
            return await next();

        if (command is not BaseCommand<TResponse> { User: { } user } || !Guid.TryParse(user.Id, out var userId))
            throw new UnauthorizedAccessException("Sign in to continue.");

        var authKey = authKeyAccessor.AuthKey;
        if (authKey is null)
            throw await RefuseAsync(command, userId, "Missing", cancellationToken);

        var stored = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => k.AccountKeyAuthHash)
            .SingleOrDefaultAsync(cancellationToken);

        var hash = SHA256.HashData(authKey);
        if (stored is null || !CryptographicOperations.FixedTimeEquals(hash, stored))
            throw await RefuseAsync(command, userId, "Invalid", cancellationToken);

        return await next();
    }

    private static bool Requires(TRequest command) =>
        command is IRequiresAuthKey && !command.GetType().IsDefined(typeof(AuthKeyExemptAttribute), inherit: true);

    private async Task<AuthKeyException> RefuseAsync(TRequest command, Guid userId, string reason, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var since = now - EmailThrottle;
        var recentlyEmailed = await applicationDbContext.AuditLogs.AnyAsync(a =>
            a.ActorUserId == userId
            && a.Action == AuditAction.AuthKeyFailed
            && a.Timestamp > since
            && a.Details != null && a.Details.Contains(EmailSentMarker), cancellationToken);

        var email = recentlyEmailed ? null : (await userManager.FindByIdAsync(userId.ToString()))?.Email;

        await auditService.LogAsync(AuditAction.AuthKeyFailed, AuditTargetType.User, userId,
            new AuthKeyFailedAuditDetails(command.GetType().Name, reason, EmailSent: email is not null),
            userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        if (email is not null)
        {
            emailService.Enqueue(EmailTemplates.FailedAuthKeyCheck(email, now));
            await emailService.SendQueuedAsync(cancellationToken);
        }

        return new AuthKeyException();
    }
}