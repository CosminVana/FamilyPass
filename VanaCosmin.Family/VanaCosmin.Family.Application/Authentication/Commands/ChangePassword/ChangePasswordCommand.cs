using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Constants;

namespace VanaCosmin.Family.Application.Authentication.Commands.ChangePassword;

[AuthKeyExempt]
[SendsEmail(EmailKind.Notification)]
public class ChangePasswordCommand : BaseCommand<CommandResponse>
{
    public string CurrentPassword { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangePasswordCommandValidator : AbstractValidator<ChangePasswordCommand>
{
    public ChangePasswordCommandValidator()
    {
        RuleFor(e => e.CurrentPassword).NotEmpty();
        RuleFor(e => e.NewPassword).NotEmpty().MinimumLength(PasswordPolicy.MinimumLength)
            .NotEqual(e => e.CurrentPassword).WithMessage("The new password must be different from the current one.");
    }
}