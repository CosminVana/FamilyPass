using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.RevokeOtherSessions;

public class RevokeOtherSessionsCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<RevokeOtherSessionsCommand, CommandResponse>
{
    public async Task<CommandResponse> Handle(RevokeOtherSessionsCommand request, CancellationToken cancellationToken)
    {
        var currentSessionId = request.User is null ? null : TokenService.GetSessionId(request.User.Principal);
        if (request.User is null || !Guid.TryParse(request.User.Id, out var userId) || currentSessionId is null)
            throw new UnauthorizedAccessException("Sign in to continue.");

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var tokens = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == userId && t.SessionId != currentSessionId && t.RevokedAt == null)
            .ToListAsync(cancellationToken);
        var signedIn = tokens.AsQueryable().ActiveHeads(now).AsEnumerable().DistinctBy(t => t.SessionId).ToList();

        foreach (var token in tokens)
            token.RevokedAt = now;

        foreach (var head in signedIn)
            await auditService.LogAsync(AuditAction.SessionRevoked, AuditTargetType.Session, head.SessionId,
                new SessionAuditDetails(head.SessionId, head.DeviceName), userId, cancellationToken);

        await applicationDbContext.SaveChangesAsync(cancellationToken);

        sessionValidator.Forget(tokens.Select(t => t.SessionId).Distinct());
        await KnownDevices.ForgetOthersAsync(applicationDbContext, userId, currentSessionId, cancellationToken);

        return CommandResponse.Ok();
    }
}