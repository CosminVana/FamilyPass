using FluentValidation;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Folders.Commands.CreateFolder;

public class CreateFolderCommand : BaseCommand<CommandResponse<FolderDto>?>
{
    public Guid VaultId { get; set; }
    public FolderWriteDto Folder { get; set; } = new();
}

public class CreateFolderCommandValidator : AbstractValidator<CreateFolderCommand>
{
    public CreateFolderCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Folder).NotNull().SetValidator(new FolderWriteDtoValidator());
    }
}

public class FolderWriteDtoValidator : AbstractValidator<FolderWriteDto>
{
    public FolderWriteDtoValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.ParentFolderId)
            .Must((dto, parentId) => parentId != dto.Id)
            .WithMessage(FolderErrors.Cycle);
        RuleFor(e => e.EncryptedName)
            .Must(name => name is not null && CryptoBlob.IsValidPayload(name, FolderErrors.MaxEncryptedNameLength))
            .WithMessage(FolderErrors.Name);
        RuleFor(e => e.KeyVersion).GreaterThan(0);
    }
}