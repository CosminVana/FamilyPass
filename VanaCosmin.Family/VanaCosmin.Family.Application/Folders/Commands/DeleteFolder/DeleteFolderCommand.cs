using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Folders.Commands.DeleteFolder;

public class DeleteFolderCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class DeleteFolderCommandValidator : AbstractValidator<DeleteFolderCommand>
{
    public DeleteFolderCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}