using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.LeaveFamily;

[SendsEmail(EmailKind.Notification)]
public class LeaveFamilyCommand : BaseCommand<CommandResponse<FamilyVaultsDto>?>
{
    public Guid FamilyId { get; set; }
}

public class LeaveFamilyCommandValidator : AbstractValidator<LeaveFamilyCommand>
{
    public LeaveFamilyCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
    }
}