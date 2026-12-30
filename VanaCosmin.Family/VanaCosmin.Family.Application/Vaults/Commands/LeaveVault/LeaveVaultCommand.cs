using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;

[SendsEmail(EmailKind.Notification)]
public class LeaveVaultCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }

    public VaultHandOverDto? HandOver { get; set; }
}

public class LeaveVaultCommandValidator : AbstractValidator<LeaveVaultCommand>
{
    public LeaveVaultCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        When(e => e.HandOver is not null, () =>
        {
            RuleFor(e => e.HandOver!.NewOwnerUserId).NotEmpty();
            RuleFor(e => e.HandOver!.EncryptedMetadata)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value, VaultErrors.MaxEncryptedMetadataLength))
                .WithMessage(VaultErrors.Metadata);
            RuleFor(e => e.HandOver!.KeyVersion).GreaterThan(0);
            RuleFor(e => e.HandOver!.RowVersion)
                .Must(value => value is not null && value.Length == VaultErrors.RowVersionLength)
                .WithMessage(VaultErrors.RowVersionRequired);
        });
    }
}