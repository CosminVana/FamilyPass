using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Commands.SetItemFavorite;

public class SetItemFavoriteCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
    public bool IsFavorite { get; set; }
}

public class SetItemFavoriteCommandValidator : AbstractValidator<SetItemFavoriteCommand>
{
    public SetItemFavoriteCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}