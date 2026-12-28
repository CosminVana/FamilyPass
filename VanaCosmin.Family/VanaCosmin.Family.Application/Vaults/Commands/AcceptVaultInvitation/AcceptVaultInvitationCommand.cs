using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Vaults.Commands.AcceptVaultInvitation;

public class AcceptVaultInvitationCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
}

public class AcceptVaultInvitationCommandValidator : AbstractValidator<AcceptVaultInvitationCommand>
{
    public AcceptVaultInvitationCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
    }
}