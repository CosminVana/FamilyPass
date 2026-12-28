using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;

public class LeaveVaultCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
}

public class LeaveVaultCommandValidator : AbstractValidator<LeaveVaultCommand>
{
    public LeaveVaultCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
    }
}