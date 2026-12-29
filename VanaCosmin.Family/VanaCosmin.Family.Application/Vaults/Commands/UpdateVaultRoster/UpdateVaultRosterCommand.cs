using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultRoster;

public class UpdateVaultRosterCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public VaultRosterDto Roster { get; set; } = new();
}

public class UpdateVaultRosterCommandValidator : AbstractValidator<UpdateVaultRosterCommand>
{
    public UpdateVaultRosterCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Roster).NotNull();
        When(e => e.Roster is not null, () =>
        {
            RuleFor(e => e.Roster.EncryptedRoster).Must(VaultRosters.IsValidRoster).WithMessage(VaultErrors.Roster);
            RuleFor(e => e.Roster.RosterVersion).GreaterThan(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterChanged);
        });
    }
}