using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Commands.TrashItem;

public class TrashItemCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class TrashItemCommandValidator : AbstractValidator<TrashItemCommand>
{
    public TrashItemCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}