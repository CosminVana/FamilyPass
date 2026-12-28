using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Queries.GetItems;

public class GetItemsQuery : BaseQuery<ItemDto[]?>
{
    public Guid VaultId { get; set; }
    public bool Deleted { get; set; }
}

public class GetItemsQueryValidator : AbstractValidator<GetItemsQuery>
{
    public GetItemsQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
    }
}