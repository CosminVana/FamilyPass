using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitations;

public class GetFamilyInvitationsQuery : BaseQuery<FamilyInvitationDto[]?>
{
    public Guid FamilyId { get; set; }
}

public class GetFamilyInvitationsQueryValidator : AbstractValidator<GetFamilyInvitationsQuery>
{
    public GetFamilyInvitationsQueryValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
    }
}