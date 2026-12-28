using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Queries.GetItem;

public class GetItemQuery : BaseQuery<ItemDto?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class GetItemQueryValidator : AbstractValidator<GetItemQuery>
{
    public GetItemQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}