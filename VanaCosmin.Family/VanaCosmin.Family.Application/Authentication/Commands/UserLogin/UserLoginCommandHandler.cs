using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserLogin;

public class UserLoginCommandHandler(
    UserManager<ApplicationUser> userManager,
    TokenService tokenService,
    RefreshTokenService refreshTokenService,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    IRequestInfoService requestInfoService,
    TimeProvider timeProvider,
    UnknownAccountLockout unknownAccounts)
    : ICommandHandler<UserLoginCommand, CommandResponse<AuthenticationResultDto>>
{
    public const string InvalidCredentials = "Invalid username or password";
    public const string LockedOut = "Too many failed sign-in attempts. Try again in 15 minutes.";
    public const string EmailNotConfirmed = "Confirm your email address before signing in.";

    public const string LockedOutKey = "LockedOut";
    public const string EmailNotConfirmedKey = "EmailNotConfirmed";

    public async Task<CommandResponse<AuthenticationResultDto>> Handle(UserLoginCommand request, CancellationToken cancellationToken)
    {
        var applicationUser = await userManager.FindByEmailAsync(request.Email);
        if (applicationUser == null)
            return UnknownAccount(request);

        if (await userManager.IsLockedOutAsync(applicationUser))
            return Failure(LockedOutKey, LockedOut);

        var deviceName = NormalizeDeviceName(request.DeviceName);

        if (!await userManager.CheckPasswordAsync(applicationUser, request.Password))
        {
            await userManager.AccessFailedAsync(applicationUser);
            var lockedOut = await userManager.IsLockedOutAsync(applicationUser);

            await auditService.LogAsync(AuditAction.SignInFailed, AuditTargetType.User, applicationUser.Id,
                new SignInAuditDetails(deviceName), applicationUser.Id, cancellationToken);
            if (lockedOut)
                await auditService.LogAsync(AuditAction.AccountLockedOut, AuditTargetType.User, applicationUser.Id,
                    new SignInAuditDetails(deviceName), applicationUser.Id, cancellationToken);
            await applicationDbContext.SaveChangesAsync(cancellationToken);

            return lockedOut ? Failure(LockedOutKey, LockedOut) : CommandResponse<AuthenticationResultDto>.Failed(InvalidCredentials);
        }

        await userManager.ResetAccessFailedCountAsync(applicationUser);

        if (userManager.Options.SignIn.RequireConfirmedEmail && !await userManager.IsEmailConfirmedAsync(applicationUser))
            return Failure(EmailNotConfirmedKey, EmailNotConfirmed);

        var newDevice = await IsNewDeviceAsync(applicationUser, deviceName, cancellationToken);

        var sessionId = Guid.NewGuid();
        var (refreshToken, entity) = refreshTokenService.Issue(applicationUser, sessionId, deviceName);
        await applicationDbContext.RefreshTokens.AddAsync(entity, cancellationToken);

        await auditService.LogAsync(AuditAction.SignedIn, AuditTargetType.Session, sessionId,
            new SessionAuditDetails(sessionId, deviceName), applicationUser.Id, cancellationToken);
        if (newDevice)
        {
            await auditService.LogAsync(AuditAction.NewDeviceLogin, AuditTargetType.Session, sessionId,
                new SessionAuditDetails(sessionId, deviceName), applicationUser.Id, cancellationToken);
            if (applicationUser.Email is not null)
                emailService.Enqueue(EmailTemplates.NewDeviceSignIn(applicationUser.Email,
                    DeviceFingerprint.Label(deviceName, requestInfoService.UserAgent),
                    requestInfoService.IpAddress, timeProvider.GetUtcNow().UtcDateTime));
        }

        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var roles = await userManager.GetRolesAsync(applicationUser);
        var token = tokenService.GenerateTokenResponse(applicationUser, roles, sessionId);

        return CommandResponse<AuthenticationResultDto>.Ok(new AuthenticationResultDto(token, refreshToken));
    }

    private async Task<bool> IsNewDeviceAsync(ApplicationUser user, string? deviceName, CancellationToken cancellationToken)
    {
        var family = DeviceFingerprint.Family(requestInfoService.UserAgent);
        var sameDeviceName = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == user.Id && t.DeviceName == deviceName)
            .Select(t => t.UserAgent)
            .Distinct()
            .ToListAsync(cancellationToken);
        if (sameDeviceName.Any(userAgent => DeviceFingerprint.Family(userAgent) == family))
            return false;

        return await applicationDbContext.RefreshTokens.AnyAsync(t => t.UserId == user.Id, cancellationToken)
            || await applicationDbContext.AuditLogs.AnyAsync(
                a => a.ActorUserId == user.Id && a.Action == AuditAction.SignedIn, cancellationToken);
    }

    private static string? NormalizeDeviceName(string? deviceName) =>
        string.IsNullOrWhiteSpace(deviceName) ? null : deviceName.Trim();

    private static string? _dummyHash;
    private static readonly ApplicationUser DummyUser = new();

    private CommandResponse<AuthenticationResultDto> UnknownAccount(UserLoginCommand request)
    {
        if (unknownAccounts.IsLockedOut(request.Email))
            return Failure(LockedOutKey, LockedOut);

        var hasher = userManager.PasswordHasher;
        _dummyHash ??= hasher.HashPassword(DummyUser, Convert.ToBase64String(Guid.NewGuid().ToByteArray()));
        hasher.VerifyHashedPassword(DummyUser, _dummyHash, request.Password ?? string.Empty);

        return unknownAccounts.RecordFailure(request.Email)
            ? Failure(LockedOutKey, LockedOut)
            : CommandResponse<AuthenticationResultDto>.Failed(InvalidCredentials);
    }

    private static CommandResponse<AuthenticationResultDto> Failure(string key, string message) =>
        CommandResponse<AuthenticationResultDto>.Failed([new ValidationFailure(key, message)]);
}