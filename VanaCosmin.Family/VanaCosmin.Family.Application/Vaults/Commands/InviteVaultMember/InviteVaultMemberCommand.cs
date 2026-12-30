using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;

[SendsEmail(EmailKind.Invitation)]
public class InviteVaultMemberCommand : BaseCommand<CommandResponse<VaultMemberDto>?>
{
    public Guid VaultId { get; set; }
    public VaultInviteDto Invite { get; set; } = new();
}

public class InviteVaultMemberCommandValidator : AbstractValidator<InviteVaultMemberCommand>
{
    public InviteVaultMemberCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Invite).NotNull();
        When(e => e.Invite is not null, () =>
        {
            RuleFor(e => e.Invite.UserId).NotEmpty();
            RuleFor(e => e.Invite.Permission).IsInEnum().WithMessage(VaultErrors.PermissionInvalid);
            RuleFor(e => e.Invite.EncryptedRoster).Must(VaultRosters.IsValidRoster).WithMessage(VaultErrors.Roster);
            RuleFor(e => e.Invite.RosterVersion).GreaterThan(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterChanged);
        });
    }
}