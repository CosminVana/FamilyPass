using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.CreateFamilyInvitation;

[SendsEmail(EmailKind.Invitation)]
public class CreateFamilyInvitationCommand : BaseCommand<CommandResponse<FamilyInvitationDto>?>
{
    public Guid FamilyId { get; set; }
    public CreateFamilyInvitationDto Invitation { get; set; } = new();
}

public class CreateFamilyInvitationCommandValidator : AbstractValidator<CreateFamilyInvitationCommand>
{
    public CreateFamilyInvitationCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.Invitation).NotNull();
        When(e => e.Invitation is not null, () =>
        {
            RuleFor(e => e.Invitation.Email)
                .Must(email => !string.IsNullOrWhiteSpace(email) && email.Trim().Length <= 256)
                .WithMessage(FamilyErrors.Email)
                .EmailAddress()
                .WithMessage(FamilyErrors.Email);
            RuleFor(e => e.Invitation.Role)
                .Must(role => role is FamilyRole.Admin or FamilyRole.Member)
                .WithMessage(FamilyErrors.Role);
            RuleFor(e => e.Invitation.PlannedVaults)
                .Must(vaults => vaults is not null
                    && vaults.Length <= FamilyErrors.MaxPlannedVaults
                    && vaults.Select(v => v.VaultId).Distinct().Count() == vaults.Length
                    && vaults.All(v => v.VaultId != Guid.Empty && Enum.IsDefined(v.Permission)))
                .WithMessage(FamilyErrors.PlannedVaults);
        });
    }
}