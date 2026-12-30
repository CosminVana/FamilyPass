using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.AnswerFamilyInvitation;

[SendsEmail(EmailKind.Notification)]
public class AnswerFamilyInvitationCommand : BaseCommand<CommandResponse?>
{
    public Guid InvitationId { get; set; }
    public bool Accept { get; set; }
}

public class AnswerFamilyInvitationCommandValidator : AbstractValidator<AnswerFamilyInvitationCommand>
{
    public AnswerFamilyInvitationCommandValidator()
    {
        RuleFor(e => e.InvitationId).NotEmpty();
    }
}