using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamily;

public class GetFamilyQuery : BaseQuery<FamilyDto?>
{
    public Guid Id { get; set; }
}

public class GetFamilyQueryValidator : AbstractValidator<GetFamilyQuery>
{
    public GetFamilyQueryValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
    }
}