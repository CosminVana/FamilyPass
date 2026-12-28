using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Commands.RestoreItem;

public class RestoreItemCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class RestoreItemCommandValidator : AbstractValidator<RestoreItemCommand>
{
    public RestoreItemCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}