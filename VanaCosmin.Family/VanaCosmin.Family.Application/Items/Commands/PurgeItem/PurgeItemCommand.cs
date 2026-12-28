using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Commands.PurgeItem;

public class PurgeItemCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class PurgeItemCommandValidator : AbstractValidator<PurgeItemCommand>
{
    public PurgeItemCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}