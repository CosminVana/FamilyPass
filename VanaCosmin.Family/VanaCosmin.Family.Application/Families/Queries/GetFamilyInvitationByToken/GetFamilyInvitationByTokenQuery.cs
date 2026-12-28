using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitationByToken;

public class GetFamilyInvitationByTokenQuery : BaseQuery<ReceivedFamilyInvitationDto?>
{
    public string Token { get; set; } = string.Empty;
}

public class GetFamilyInvitationByTokenQueryValidator : AbstractValidator<GetFamilyInvitationByTokenQuery>
{
    public GetFamilyInvitationByTokenQueryValidator()
    {
        RuleFor(e => e.Token).NotEmpty().MaximumLength(64);
    }
}