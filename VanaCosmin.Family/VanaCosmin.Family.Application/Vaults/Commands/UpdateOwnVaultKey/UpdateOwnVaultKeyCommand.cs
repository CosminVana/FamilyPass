using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateOwnVaultKey;

public class UpdateOwnVaultKeyCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public OwnVaultKeyDto Key { get; set; } = new();
}

public class UpdateOwnVaultKeyCommandValidator : AbstractValidator<UpdateOwnVaultKeyCommand>
{
    public UpdateOwnVaultKeyCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Key).NotNull();
        When(e => e.Key is not null, () =>
        {
            RuleFor(e => e.Key.EncryptedVaultKey)
                .Must(value => value is not null && CryptoBlob.IsValidWrappedKey(value))
                .WithMessage(VaultErrors.OwnVaultKey);
            RuleFor(e => e.Key.KeyVersion).GreaterThanOrEqualTo(VaultErrors.InitialVersion);
        });
    }
}