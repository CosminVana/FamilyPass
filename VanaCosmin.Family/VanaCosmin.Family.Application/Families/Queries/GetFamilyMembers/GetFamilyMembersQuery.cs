using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyMembers;

public class GetFamilyMembersQuery : BaseQuery<FamilyMemberDto[]?>
{
    public Guid FamilyId { get; set; }
}

public class GetFamilyMembersQueryValidator : AbstractValidator<GetFamilyMembersQuery>
{
    public GetFamilyMembersQueryValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
    }
}