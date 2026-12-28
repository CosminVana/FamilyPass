using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.RevokeFamilyInvitation;

public class RevokeFamilyInvitationCommand : BaseCommand<CommandResponse?>
{
    public Guid FamilyId { get; set; }
    public Guid InvitationId { get; set; }
}

public class RevokeFamilyInvitationCommandValidator : AbstractValidator<RevokeFamilyInvitationCommand>
{
    public RevokeFamilyInvitationCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.InvitationId).NotEmpty();
    }
}