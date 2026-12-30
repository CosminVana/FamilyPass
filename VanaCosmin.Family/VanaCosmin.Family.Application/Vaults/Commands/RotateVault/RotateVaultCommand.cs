using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Commands.RotateVault;

[SendsEmail(EmailKind.Notification)]
public class RotateVaultCommand : BaseCommand<CommandResponse?>
{
    public Guid VaultId { get; set; }
    public VaultRotationDto Rotation { get; set; } = new();
}

public class RotateVaultCommandValidator : AbstractValidator<RotateVaultCommand>
{
    public RotateVaultCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Rotation).NotNull().SetValidator(new VaultRotationDtoValidator());
    }
}