using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserLogout;

public class UserLogoutCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<UserLogoutCommand, CommandResponse>
{
    public async Task<CommandResponse> Handle(UserLogoutCommand request, CancellationToken cancellationToken)
    {
        var hash = RefreshTokenService.Hash(request.RefreshToken);
        if (hash is null)
            return CommandResponse.Ok();

        var token = await applicationDbContext.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null || token.RevokedAt is not null)
            return CommandResponse.Ok();

        token.RevokedAt = timeProvider.GetUtcNow().UtcDateTime;
        await auditService.LogAsync(AuditAction.SignedOut, AuditTargetType.Session, token.SessionId,
            new SessionAuditDetails(token.SessionId, token.DeviceName), actorUserId: token.UserId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        sessionValidator.Forget(token.SessionId);

        return CommandResponse.Ok();
    }
}