using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Items.Queries.GetItemRevisions;

public class GetItemRevisionsQuery : BaseQuery<ItemRevisionDto[]?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
}

public class GetItemRevisionsQueryValidator : AbstractValidator<GetItemRevisionsQuery>
{
    public GetItemRevisionsQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
    }
}