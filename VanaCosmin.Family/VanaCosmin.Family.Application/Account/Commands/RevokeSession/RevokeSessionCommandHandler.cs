using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.RevokeSession;

public class RevokeSessionCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<RevokeSessionCommand, CommandResponse?>
{
    public const string CurrentSession = "This is the device you are using. Sign out instead.";

    public async Task<CommandResponse?> Handle(RevokeSessionCommand request, CancellationToken cancellationToken)
    {
        if (request.User is null || !Guid.TryParse(request.User.Id, out var userId))
            throw new UnauthorizedAccessException("Sign in to continue.");

        var currentSessionId = TokenService.GetSessionId(request.User.Principal);
        if (request.SessionId == currentSessionId)
            return CommandResponse.Failed([new ValidationFailure(nameof(RevokeSessionCommand.SessionId), CurrentSession)]);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var tokens = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == userId && t.SessionId == request.SessionId && t.RevokedAt == null)
            .ToListAsync(cancellationToken);
        var head = tokens.AsQueryable().ActiveHeads(now).FirstOrDefault();
        if (head is null)
            return null;

        foreach (var token in tokens)
            token.RevokedAt = now;

        await auditService.LogAsync(AuditAction.SessionRevoked, AuditTargetType.Session, request.SessionId,
            new SessionAuditDetails(request.SessionId, head.DeviceName), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        sessionValidator.Forget(request.SessionId);
        await KnownDevices.ForgetAsync(applicationDbContext, userId, request.SessionId, currentSessionId, cancellationToken);

        return CommandResponse.Ok();
    }
}