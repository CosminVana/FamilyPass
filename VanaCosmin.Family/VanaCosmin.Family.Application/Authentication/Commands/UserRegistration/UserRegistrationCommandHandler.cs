using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;

public class UserRegistrationCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    EmailConfirmationService emailConfirmationService,
    UnconfirmedAccountRemover unconfirmedAccountRemover,
    RegistrationIdReservations idReservations,
    RegistrationConfig registrationConfig,
    AccountKeyProtector accountKeyProtector,
    TimeProvider timeProvider)
    : ICommandHandler<UserRegistrationCommand, CommandResponse>
{
    public const string IdTaken = "Generated identifiers are already in use. Try again.";

    public async Task<CommandResponse> Handle(UserRegistrationCommand request, CancellationToken cancellationToken)
    {
        var normalizedEmail = userManager.NormalizeEmail(request.Email)!;
        var bundle = request.KeyBundle;
        if (await BelongsToSomeoneElseAsync(bundle.UserId, bundle.PersonalVault.Id, normalizedEmail, cancellationToken)
            || !await idReservations.TryReserveAsync(normalizedEmail, [bundle.UserId, bundle.PersonalVault.Id], cancellationToken))
            return CommandResponse.Failed(IdTaken);

        var existing = await userManager.Users.AsNoTracking()
            .SingleOrDefaultAsync(u => u.NormalizedEmail == normalizedEmail, cancellationToken);
        if (existing is { EmailConfirmed: true })
            return await AnswerForExistingAccount(existing, request.LoginPassword);

        await using var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken);

        if (existing is not null && !await unconfirmedAccountRemover.RemoveWithinTransactionAsync(existing.Id, cancellationToken))
        {
            await transaction.RollbackAsync(cancellationToken);
            return await AnswerForExistingAccount(existing, request.LoginPassword);
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var user = new ApplicationUser
        {
            Id = bundle.UserId,
            Email = request.Email,
            UserName = request.Email,
            CreatedAt = now,
            EmailConfirmed = registrationConfig.AutoConfirmEmail,
        };

        var result = await userManager.CreateAsync(user, request.LoginPassword);
        if (!result.Succeeded)
        {
            await transaction.RollbackAsync(cancellationToken);
            if (result.Errors.Any(e => e.Code is nameof(IdentityErrorDescriber.DuplicateEmail) or nameof(IdentityErrorDescriber.DuplicateUserName)))
            {
                emailService.Enqueue(EmailTemplates.AlreadyRegistered(request.Email));
                return CommandResponse.Ok();
            }
            return ToFailure(result);
        }

        result = await userManager.AddToRoleAsync(user, Roles.User);
        if (!result.Succeeded)
        {
            await transaction.RollbackAsync(cancellationToken);
            return ToFailure(result);
        }

        applicationDbContext.UserKeys.Add(new UserKeys
        {
            UserId = user.Id,
            KdfAlgorithm = KdfAlgorithm.Argon2id,
            KdfSalt = bundle.KdfSalt,
            KdfMemoryKiB = bundle.KdfMemoryKiB,
            KdfIterations = bundle.KdfIterations,
            EncryptedAccountKey = await accountKeyProtector.ProtectAsync(user.Id, bundle.EncryptedAccountKey, cancellationToken),
            AccountKeyAuthHash = SHA256.HashData(request.AuthKey),
            AccountKeyVersion = UserRegistrationCommand.InitialVersion,
            MasterPasswordVersion = UserRegistrationCommand.InitialVersion,
            PublicEncryptionKey = bundle.PublicEncryptionKey,
            PublicSigningKey = bundle.PublicSigningKey,
            PublicKeySignature = bundle.PublicKeySignature,
            EncryptedPrivateEncryptionKey = bundle.EncryptedPrivateEncryptionKey,
            EncryptedPrivateSigningKey = bundle.EncryptedPrivateSigningKey,
            EncryptedContacts = bundle.EncryptedContacts,
            AccountKeyCreatedAt = now,
            UpdatedAt = now,
        });

        var vault = bundle.PersonalVault;
        applicationDbContext.Vaults.Add(new Vault
        {
            Id = vault.Id,
            Type = VaultType.Personal,
            OwnerUserId = user.Id,
            EncryptedMetadata = vault.EncryptedMetadata,
            EncryptedRoster = vault.EncryptedRoster,
            RosterVersion = UserRegistrationCommand.InitialVersion,
            CurrentKeyVersion = UserRegistrationCommand.InitialVersion,
            CreatedAt = now,
        });

        applicationDbContext.VaultMembers.Add(new VaultMember
        {
            VaultId = vault.Id,
            UserId = user.Id,
            Permission = VaultPermission.Manage,
            Status = VaultMemberStatus.Active,
            InvitedByUserId = user.Id,
            KeyVersion = UserRegistrationCommand.InitialVersion,
            WrapType = WrapType.AccountKey,
            EncryptedVaultKey = vault.EncryptedVaultKey,
            CreatedAt = now,
        });

        await auditService.LogAsync(AuditAction.UserRegistered, AuditTargetType.User, user.Id,
            actorUserId: user.Id, cancellationToken: cancellationToken);

        await applicationDbContext.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (!user.EmailConfirmed)
            await emailConfirmationService.EnqueueAsync(user);

        return CommandResponse.Ok();
    }

    private async Task<bool> BelongsToSomeoneElseAsync(Guid userId, Guid vaultId, string normalizedEmail, CancellationToken cancellationToken) =>
        await userManager.Users.AnyAsync(u => u.Id == userId && u.NormalizedEmail != normalizedEmail, cancellationToken)
        || await applicationDbContext.Vaults.AnyAsync(v => v.Id == vaultId
            && (v.Type != VaultType.Personal || v.OwnerUser!.NormalizedEmail != normalizedEmail), cancellationToken);

    private async Task<CommandResponse> AnswerForExistingAccount(ApplicationUser existing, string loginPassword)
    {
        var errors = new List<IdentityError>();
        foreach (var validator in userManager.PasswordValidators)
        {
            var validation = await validator.ValidateAsync(userManager, existing, loginPassword);
            errors.AddRange(validation.Errors);
        }
        if (errors.Count > 0)
            return ToFailure(IdentityResult.Failed([.. errors]));

        _ = userManager.PasswordHasher.HashPassword(existing, loginPassword);

        emailService.Enqueue(EmailTemplates.AlreadyRegistered(existing.Email!));
        return CommandResponse.Ok();
    }

    private static CommandResponse ToFailure(IdentityResult result) =>
        CommandResponse.Failed(result.Errors.Select(e => new ValidationFailure(
            e.Code.StartsWith("Password", StringComparison.Ordinal) ? nameof(UserRegistrationCommand.LoginPassword) : string.Empty,
            e.Description)));
}