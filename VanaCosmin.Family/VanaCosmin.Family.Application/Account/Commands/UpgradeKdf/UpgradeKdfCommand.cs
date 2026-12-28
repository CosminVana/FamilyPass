using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.UpgradeKdf;

public class UpgradeKdfCommand : BaseCommand<CommandResponse<MasterPasswordVersionDto>?>
{
    public MasterPasswordWrapDto Wrap { get; set; } = new();
}

public class UpgradeKdfCommandValidator : AbstractValidator<UpgradeKdfCommand>
{
    public UpgradeKdfCommandValidator()
    {
        RuleFor(e => e.Wrap).NotNull().SetValidator(new MasterPasswordWraps.Validator());
    }
}