using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.RefreshSession;

public class RefreshSessionCommandHandler(
    IApplicationDbContext applicationDbContext,
    UserManager<ApplicationUser> userManager,
    TokenService tokenService,
    RefreshTokenService refreshTokenService,
    IAuditService auditService,
    IEmailService emailService,
    SessionValidator sessionValidator,
    JwtConfig jwtConfig,
    TimeProvider timeProvider)
    : ICommandHandler<RefreshSessionCommand, CommandResponse<AuthenticationResultDto>>
{
    public const string InvalidSession = "The session is no longer valid. Sign in again.";
    public const string ConcurrentRefresh = "The session was refreshed by another request. Retry.";

    public async Task<CommandResponse<AuthenticationResultDto>> Handle(RefreshSessionCommand request, CancellationToken cancellationToken)
    {
        var hash = RefreshTokenService.Hash(request.RefreshToken);
        if (hash is null)
            return Invalid();

        var token = await applicationDbContext.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null || token.RevokedAt is not null)
            return Invalid();

        var now = timeProvider.GetUtcNow().UtcDateTime;

        if (token.ReplacedByTokenHash is not null)
        {
            if (now - token.LastUsedAt <= TimeSpan.FromSeconds(jwtConfig.ConcurrentRefreshGraceSeconds))
                return CommandResponse<AuthenticationResultDto>.Failed(ConcurrentRefresh);

            await RevokeSessionAfterReuseAsync(token, now, cancellationToken);
            return Invalid();
        }

        if (token.ExpiresAt <= now || refreshTokenService.HasReachedMaximumAge(token))
            return Invalid();

        var user = await userManager.FindByIdAsync(token.UserId.ToString());
        if (user is null || user.SecurityStamp != token.SecurityStamp)
        {
            await SessionRevocation.EndAsync(applicationDbContext, token.SessionId, now, cancellationToken);
            sessionValidator.Forget(token.SessionId);
            return Invalid();
        }

        var (issued, replacement) = refreshTokenService.Continue(user, token);
        token.ReplacedByTokenHash = replacement.TokenHash;
        token.LastUsedAt = now;
        await applicationDbContext.RefreshTokens.AddAsync(replacement, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return CommandResponse<AuthenticationResultDto>.Failed(ConcurrentRefresh);
        }

        var roles = await userManager.GetRolesAsync(user);
        var accessToken = tokenService.GenerateTokenResponse(user, roles, token.SessionId);

        return CommandResponse<AuthenticationResultDto>.Ok(new AuthenticationResultDto(accessToken, issued));
    }

    private async Task RevokeSessionAfterReuseAsync(RefreshToken token, DateTime now, CancellationToken cancellationToken)
    {
        if (!await SessionRevocation.EndAsync(applicationDbContext, token.SessionId, now, cancellationToken))
            return;

        sessionValidator.Forget(token.SessionId);
        await KnownDevices.ForgetAsync(applicationDbContext, token.UserId, token.SessionId, currentSessionId: null, cancellationToken);

        await auditService.LogAsync(AuditAction.RefreshTokenReuseDetected, AuditTargetType.Session, token.SessionId,
            new SessionAuditDetails(token.SessionId, token.DeviceName), actorUserId: token.UserId, cancellationToken);

        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var user = await userManager.FindByIdAsync(token.UserId.ToString());
        if (user?.Email is not null)
            emailService.Enqueue(EmailTemplates.SessionReuseDetected(user.Email, now));
    }

    private static CommandResponse<AuthenticationResultDto> Invalid() => CommandResponse<AuthenticationResultDto>.Failed(InvalidSession);
}