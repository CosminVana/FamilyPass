using FluentValidation;
using VanaCosmin.Family.Application.Folders;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults.Services;

public sealed class VaultRotationDtoValidator : AbstractValidator<VaultRotationDto>
{
    public VaultRotationDtoValidator()
    {
        RuleFor(e => e.ExpectedKeyVersion).GreaterThanOrEqualTo(VaultErrors.InitialVersion);
        RuleFor(e => e.NewKeyVersion).Equal(e => e.ExpectedKeyVersion + 1).WithMessage(VaultErrors.RotationVersion);
        RuleFor(e => e.EncryptedMetadata)
            .Must(m => CryptoBlob.IsValidPayload(m, VaultErrors.MaxEncryptedMetadataLength)).WithMessage(VaultErrors.Metadata);
        RuleFor(e => e.EncryptedRoster).Must(VaultRosters.IsValidRoster).WithMessage(VaultErrors.Roster);
        RuleFor(e => e.RosterVersion).GreaterThan(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterChanged);
        RuleFor(e => e.Members).NotEmpty().WithMessage(VaultErrors.RotationMembers);
        RuleForEach(e => e.Members).ChildRules(member =>
        {
            member.RuleFor(m => m.UserId).NotEmpty();
            member.RuleFor(m => m.WrapType).IsInEnum();
        });
        RuleForEach(e => e.Items).ChildRules(item =>
        {
            item.RuleFor(i => i.Id).NotEmpty();
            item.RuleFor(i => i.EncryptedItemKey).Must(k => CryptoBlob.IsValidWrappedKey(k)).WithMessage(VaultErrors.RotationItems);
            item.RuleFor(i => i.EncryptedPayload).Must(p => CryptoBlob.IsValidPayload(p)).WithMessage(VaultErrors.RotationItems);
            item.RuleFor(i => i.Revisions).NotNull();
            item.RuleForEach(i => i.Revisions).ChildRules(revision =>
                revision.RuleFor(r => r.EncryptedPayload).Must(p => CryptoBlob.IsValidPayload(p)).WithMessage(VaultErrors.RotationItems));
        });
        RuleForEach(e => e.Folders).ChildRules(folder =>
        {
            folder.RuleFor(f => f.Id).NotEmpty();
            folder.RuleFor(f => f.EncryptedName)
                .Must(n => CryptoBlob.IsValidPayload(n, FolderErrors.MaxEncryptedNameLength)).WithMessage(VaultErrors.RotationFolders);
        });
    }
}