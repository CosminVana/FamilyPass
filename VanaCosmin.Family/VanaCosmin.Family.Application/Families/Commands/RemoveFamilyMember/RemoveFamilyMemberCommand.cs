using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.RemoveFamilyMember;

[SendsEmail(EmailKind.Notification)]
public class RemoveFamilyMemberCommand : BaseCommand<CommandResponse<FamilyMemberRemovalDto>?>
{
    public Guid FamilyId { get; set; }
    public Guid UserId { get; set; }
}

public class RemoveFamilyMemberCommandValidator : AbstractValidator<RemoveFamilyMemberCommand>
{
    public RemoveFamilyMemberCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.UserId).NotEmpty();
    }
}