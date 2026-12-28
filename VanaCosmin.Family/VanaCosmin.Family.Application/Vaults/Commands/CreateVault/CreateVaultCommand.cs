using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.CreateVault;

public class CreateVaultCommand : BaseCommand<CommandResponse<VaultDto>?>
{
    public CreateVaultDto Vault { get; set; } = new();
}

public class CreateVaultCommandValidator : AbstractValidator<CreateVaultCommand>
{
    public CreateVaultCommandValidator()
    {
        RuleFor(e => e.Vault).NotNull();
        When(e => e.Vault is not null, () =>
        {
            RuleFor(e => e.Vault.Id).NotEmpty();
            RuleFor(e => e.Vault.Type).Must(type => type is VaultType.Shared or VaultType.Family).WithMessage(VaultErrors.OnlyShared);
            RuleFor(e => e.Vault.FamilyId)
                .Must((command, familyId) => command.Vault.Type == VaultType.Family
                    ? familyId is { } id && id != Guid.Empty
                    : familyId is null)
                .WithMessage(VaultErrors.FamilyId);
            RuleFor(e => e.Vault.EncryptedMetadata)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value, VaultErrors.MaxEncryptedMetadataLength))
                .WithMessage(VaultErrors.Metadata);
            RuleFor(e => e.Vault.EncryptedRoster)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value, VaultErrors.MaxEncryptedRosterLength))
                .WithMessage(VaultErrors.Roster);
            RuleFor(e => e.Vault.RosterVersion).Equal(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterVersion);
            RuleFor(e => e.Vault.OwnVaultKey)
                .Must(value => value is not null && CryptoBlob.IsValidWrappedKey(value))
                .WithMessage(VaultErrors.OwnVaultKey);
        });
    }
}