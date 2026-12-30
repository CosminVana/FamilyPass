using FluentValidation;
using VanaCosmin.Family.Application.Account.Commands.UpdateContacts;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Account.Commands.RotateAccountKeys;

[RequiresStepUp]
[SendsEmail(EmailKind.Notification)]
public class RotateAccountKeysCommand : BaseCommand<CommandResponse<AccountKeyVersionDto>?>
{
    public AccountKeyRotationDto Rotation { get; set; } = new();
}

public class RotateAccountKeysCommandValidator : AbstractValidator<RotateAccountKeysCommand>
{
    private const string WrappedKey = "Must be a 73-byte wrapped key.";

    public RotateAccountKeysCommandValidator()
    {
        RuleFor(e => e.Rotation).NotNull();
        When(e => e.Rotation is not null, () =>
        {
            RuleFor(e => e.Rotation.ExpectedAccountKeyVersion).GreaterThanOrEqualTo(1);
            RuleFor(e => e.Rotation.NewAuthKey).Must(k => k is { Length: CryptoBlob.KeyLength }).WithMessage("Must be 32 bytes.");
            RuleFor(e => e.Rotation.NewSalt).Must(s => s is { Length: KdfPolicy.SaltLength }).WithMessage("Must be 16 bytes.");
            RuleFor(e => e.Rotation.KdfMemoryKiB).Must(KdfPolicy.IsValidMemoryKiB).WithMessage(AccountErrors.InvalidKdfMemory);
            RuleFor(e => e.Rotation.KdfIterations).Must(KdfPolicy.IsValidIterations).WithMessage(AccountErrors.InvalidKdfIterations);
            RuleFor(e => e.Rotation.EncryptedAccountKey).Must(IsWrappedKey).WithMessage(WrappedKey);
            RuleFor(e => e.Rotation.PublicEncryptionKey).Must(k => k is { Length: CryptoBlob.KeyLength }).WithMessage("Must be 32 bytes.");
            RuleFor(e => e.Rotation.PublicSigningKey).Must(k => k is { Length: Ed25519Verifier.PublicKeyLength }).WithMessage("Must be 32 bytes.");
            RuleFor(e => e.Rotation.PublicKeySignature).Must(k => k is { Length: Ed25519Verifier.SignatureLength }).WithMessage("Must be 64 bytes.");
            RuleFor(e => e.Rotation.EncryptedPrivateEncryptionKey).Must(IsWrappedKey).WithMessage(WrappedKey);
            RuleFor(e => e.Rotation.EncryptedPrivateSigningKey).Must(IsWrappedKey).WithMessage(WrappedKey);
            RuleFor(e => e.Rotation.EncryptedContacts)
                .Must(c => c is not null && CryptoBlob.IsValidPayload(c, UpdateContactsCommand.MaxEncryptedContactsLength))
                .WithMessage(AccountErrors.RotationContacts);
            RuleFor(e => e.Rotation.OwnVaultKeys).NotNull();
            RuleForEach(e => e.Rotation.OwnVaultKeys).ChildRules(own =>
            {
                own.RuleFor(o => o.VaultId).NotEmpty();
                own.RuleFor(o => o.KeyVersion).GreaterThanOrEqualTo(1);
                own.RuleFor(o => o.EncryptedVaultKey).Must(IsWrappedKey).WithMessage(WrappedKey);
            });
            RuleFor(e => e.Rotation.VaultRotations).NotNull();
            RuleForEach(e => e.Rotation.VaultRotations).ChildRules(vault =>
            {
                vault.RuleFor(v => v.VaultId).NotEmpty();
                vault.RuleFor(v => v.Rotation).NotNull().SetValidator(new VaultRotationDtoValidator());
            });
            RuleFor(e => e.Rotation.RotationPendingVaultIds).NotNull();
        });
    }

    private static bool IsWrappedKey(byte[]? value) => value is not null && CryptoBlob.IsValidWrappedKey(value);
}