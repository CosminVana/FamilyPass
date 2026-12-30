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

        var token = await applicationDbContext.RefreshTokens.AsNoTracking().FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null
            || !await SessionRevocation.EndAsync(applicationDbContext, token.SessionId, timeProvider.GetUtcNow().UtcDateTime, cancellationToken))
            return CommandResponse.Ok();

        sessionValidator.Forget(token.SessionId);
        await auditService.LogAsync(AuditAction.SignedOut, AuditTargetType.Session, token.SessionId,
            new SessionAuditDetails(token.SessionId, token.DeviceName), actorUserId: token.UserId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}