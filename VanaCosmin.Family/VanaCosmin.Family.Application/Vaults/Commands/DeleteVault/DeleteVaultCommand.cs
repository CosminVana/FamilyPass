using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Vaults.Commands.DeleteVault;

public class DeleteVaultCommand : BaseCommand<CommandResponse?>
{
    public Guid Id { get; set; }
}

public class DeleteVaultCommandValidator : AbstractValidator<DeleteVaultCommand>
{
    public DeleteVaultCommandValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
    }
}