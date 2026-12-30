using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.ChangeMasterPassword;

[RequiresStepUp]
[SendsEmail(EmailKind.Notification)]
public class ChangeMasterPasswordCommand : BaseCommand<CommandResponse<MasterPasswordVersionDto>?>
{
    public MasterPasswordWrapDto Wrap { get; set; } = new();
}

public class ChangeMasterPasswordCommandValidator : AbstractValidator<ChangeMasterPasswordCommand>
{
    public ChangeMasterPasswordCommandValidator()
    {
        RuleFor(e => e.Wrap).NotNull().SetValidator(new MasterPasswordWraps.Validator());
    }
}