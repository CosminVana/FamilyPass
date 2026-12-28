using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;

public class UpdateVaultMemberCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public Guid UserId { get; set; }
    public VaultMemberUpdateDto Update { get; set; } = new();
}

public class UpdateVaultMemberCommandValidator : AbstractValidator<UpdateVaultMemberCommand>
{
    public UpdateVaultMemberCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Update).NotNull();
        When(e => e.Update is not null, () =>
        {
            RuleFor(e => e.Update.Permission).IsInEnum().WithMessage(VaultErrors.PermissionInvalid);
            RuleFor(e => e.Update.EncryptedRoster).Must(VaultRosters.IsValidRoster).WithMessage(VaultErrors.Roster);
            RuleFor(e => e.Update.RosterVersion).GreaterThan(VaultErrors.InitialVersion).WithMessage(VaultErrors.RosterChanged);
        });
    }
}