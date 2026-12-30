using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults.Commands.ConfirmVaultMember;

[SendsEmail(EmailKind.Notification)]
public class ConfirmVaultMemberCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid UserId { get; set; }
    public VaultMemberKeyDto Key { get; set; } = new();
}

public class ConfirmVaultMemberCommandValidator : AbstractValidator<ConfirmVaultMemberCommand>
{
    public ConfirmVaultMemberCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Key).NotNull();
        When(e => e.Key is not null, () =>
        {
            RuleFor(e => e.Key.EncryptedVaultKey)
                .Must(value => value is not null && CryptoBlob.IsValidSealedVaultKey(value))
                .WithMessage(VaultErrors.SealedVaultKey);
            RuleFor(e => e.Key.KeyVersion).GreaterThanOrEqualTo(VaultErrors.InitialVersion);
            RuleFor(e => e.Key.GrantSignature)
                .Must(value => value is not null && value.Length == Ed25519Verifier.SignatureLength)
                .WithMessage(VaultErrors.GrantSignature);
        });
    }
}