using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMetadata;

public class UpdateVaultMetadataCommand : BaseCommand<CommandResponse<VaultDto>?>
{
    public Guid Id { get; set; }
    public VaultMetadataUpdateDto Metadata { get; set; } = new();
}

public class UpdateVaultMetadataCommandValidator : AbstractValidator<UpdateVaultMetadataCommand>
{
    public UpdateVaultMetadataCommandValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.Metadata).NotNull();
        When(e => e.Metadata is not null, () =>
        {
            RuleFor(e => e.Metadata.EncryptedMetadata)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value, VaultErrors.MaxEncryptedMetadataLength))
                .WithMessage(VaultErrors.Metadata);
            RuleFor(e => e.Metadata.KeyVersion).GreaterThan(0);
            RuleFor(e => e.Metadata.RowVersion)
                .Must(value => value is not null && value.Length == VaultErrors.RowVersionLength)
                .WithMessage(VaultErrors.RowVersionRequired);
        });
    }
}