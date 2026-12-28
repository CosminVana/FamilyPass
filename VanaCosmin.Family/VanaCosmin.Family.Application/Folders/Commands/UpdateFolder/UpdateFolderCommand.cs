using FluentValidation;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Folders.Commands.UpdateFolder;

public class UpdateFolderCommand : BaseCommand<CommandResponse<FolderDto>?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
    public FolderUpdateDto Folder { get; set; } = new();
}

public class UpdateFolderCommandValidator : AbstractValidator<UpdateFolderCommand>
{
    public const int RowVersionLength = 8;

    public UpdateFolderCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.Folder).NotNull().SetValidator(new FolderUpdateDtoValidator());
        RuleFor(e => e.Folder.ParentFolderId)
            .Must((command, parentId) => parentId != command.Id)
            .When(e => e.Folder is not null)
            .WithMessage(FolderErrors.Cycle);
    }
}

public class FolderUpdateDtoValidator : AbstractValidator<FolderUpdateDto>
{
    public FolderUpdateDtoValidator()
    {
        RuleFor(e => e.EncryptedName)
            .Must(name => name is not null && CryptoBlob.IsValidPayload(name, FolderErrors.MaxEncryptedNameLength))
            .WithMessage(FolderErrors.Name);
        RuleFor(e => e.KeyVersion).GreaterThan(0);
        RuleFor(e => e.RowVersion)
            .Must(version => version is not null && version.Length == UpdateFolderCommandValidator.RowVersionLength)
            .WithMessage("The row version is required.");
    }
}