using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;

[SendsEmail(EmailKind.Notification)]
public class RemoveVaultMemberCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid UserId { get; set; }

    public VaultRosterDto? Roster { get; set; }
}

public class RemoveVaultMemberCommandValidator : AbstractValidator<RemoveVaultMemberCommand>
{
    public RemoveVaultMemberCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.UserId).NotEmpty();
        When(e => e.Roster is not null, () =>
        {
            RuleFor(e => e.Roster!.EncryptedRoster).Must(VaultRosters.IsValidRoster).WithMessage(VaultErrors.Roster);
            RuleFor(e => e.Roster!.RosterVersion).GreaterThan(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterChanged);
        });
    }
}