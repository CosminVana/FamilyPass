using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetMyFamilyInvitations;

public class GetMyFamilyInvitationsQuery : BaseQuery<ReceivedFamilyInvitationDto[]>
{
    public const string PendingStatus = "pending";

    public string Status { get; set; } = PendingStatus;
}

public class GetMyFamilyInvitationsQueryValidator : AbstractValidator<GetMyFamilyInvitationsQuery>
{
    public GetMyFamilyInvitationsQueryValidator()
    {
        RuleFor(e => e.Status)
            .Must(status => string.Equals(status, GetMyFamilyInvitationsQuery.PendingStatus, StringComparison.OrdinalIgnoreCase))
            .WithMessage("Only status=pending is supported.");
    }
}