using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Commands.EmptyTrash;

public class EmptyTrashCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }

    public bool Deleted { get; set; }
}

public class EmptyTrashCommandValidator : AbstractValidator<EmptyTrashCommand>
{
    public EmptyTrashCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Deleted).Equal(true).WithMessage(ItemErrors.EmptyTrashOnly);
    }
}