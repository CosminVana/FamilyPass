using FluentValidation;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Common.Constants;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;

[AuthKeyExempt]
public class UserRegistrationCommand : BaseCommand<CommandResponse>
{
    public const int InitialVersion = 1;

    public string Email { get; set; } = string.Empty;
    public string LoginPassword { get; set; } = string.Empty;

    public byte[] AuthKey { get; set; } = [];

    public KeyBundleDto KeyBundle { get; set; } = new();
}

public class UserRegistrationCommandValidator : AbstractValidator<UserRegistrationCommand>
{
    public const int MaxMetadataLength = VaultErrors.MaxEncryptedMetadataLength;

    public const string InvalidKdfMemory = "Memory must be a whole number of MiB between 19 MiB and 512 MiB.";
    public const string InvalidKdfIterations = "Iterations must be between 2 and 10.";
    public const string InvalidSignature = "The public key signature is invalid.";

    public UserRegistrationCommandValidator()
    {
        RuleFor(e => e.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(e => e.LoginPassword).NotEmpty().MinimumLength(PasswordPolicy.MinimumLength);
        RuleFor(e => e.AuthKey).Must(HasLength(CryptoBlob.KeyLength)).WithMessage("Must be 32 bytes.");
        RuleFor(e => e.KeyBundle).NotNull().SetValidator(new KeyBundleValidator());
    }

    internal static Func<byte[]?, bool> HasLength(int length) => value => value is not null && value.Length == length;

    internal static bool IsWrappedKey(byte[]? value) => value is not null && CryptoBlob.IsValidWrappedKey(value);

    private sealed class KeyBundleValidator : AbstractValidator<KeyBundleDto>
    {
        public KeyBundleValidator()
        {
            RuleFor(e => e.UserId).NotEmpty();
            RuleFor(e => e.KdfSalt).Must(HasLength(KdfPolicy.SaltLength)).WithMessage("Must be 16 bytes.");
            RuleFor(e => e.KdfMemoryKiB).Must(KdfPolicy.IsValidMemoryKiB).WithMessage(InvalidKdfMemory);
            RuleFor(e => e.KdfIterations).Must(KdfPolicy.IsValidIterations).WithMessage(InvalidKdfIterations);
            RuleFor(e => e.EncryptedAccountKey).Must(IsWrappedKey).WithMessage(WrappedKeyMessage);
            RuleFor(e => e.PublicEncryptionKey).Must(HasLength(CryptoBlob.KeyLength)).WithMessage("Must be 32 bytes.");
            RuleFor(e => e.PublicSigningKey).Must(HasLength(Ed25519Verifier.PublicKeyLength)).WithMessage("Must be 32 bytes.");
            RuleFor(e => e.PublicKeySignature)
                .Must(HasLength(Ed25519Verifier.SignatureLength)).WithMessage("Must be 64 bytes.")
                .DependentRules(() =>
                    RuleFor(e => e.PublicKeySignature).Must(HasValidSelfSignature).WithMessage(InvalidSignature));
            RuleFor(e => e.EncryptedPrivateEncryptionKey).Must(IsWrappedKey).WithMessage(WrappedKeyMessage);
            RuleFor(e => e.EncryptedPrivateSigningKey).Must(IsWrappedKey).WithMessage(WrappedKeyMessage);
            RuleFor(e => e.EncryptedContacts)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value))
                .WithMessage($"Must be an encrypted blob of at most {CryptoBlob.DefaultMaxPayloadLength} bytes.");
            RuleFor(e => e.PersonalVault).NotNull().SetValidator(new PersonalVaultValidator());
        }

        private static bool HasValidSelfSignature(KeyBundleDto bundle, byte[] signature) =>
            bundle.PublicEncryptionKey is { Length: CryptoBlob.KeyLength }
            && bundle.PublicSigningKey is { Length: Ed25519Verifier.PublicKeyLength }
            && Ed25519Verifier.Verify(
                bundle.PublicSigningKey,
                SignedMessages.PublicKeys(bundle.UserId, UserRegistrationCommand.InitialVersion, bundle.PublicEncryptionKey, bundle.PublicSigningKey),
                signature);
    }

    private sealed class PersonalVaultValidator : AbstractValidator<PersonalVaultDto>
    {
        public PersonalVaultValidator()
        {
            RuleFor(e => e.Id).NotEmpty();
            RuleFor(e => e.EncryptedMetadata)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value, MaxMetadataLength))
                .WithMessage($"Must be an encrypted blob of at most {MaxMetadataLength} bytes.");
            RuleFor(e => e.EncryptedRoster)
                .Must(value => value is not null && CryptoBlob.IsValidPayload(value))
                .WithMessage($"Must be an encrypted blob of at most {CryptoBlob.DefaultMaxPayloadLength} bytes.");
            RuleFor(e => e.EncryptedVaultKey).Must(IsWrappedKey).WithMessage(WrappedKeyMessage);
        }
    }

    private const string WrappedKeyMessage = "Must be a 73-byte wrapped key.";
}