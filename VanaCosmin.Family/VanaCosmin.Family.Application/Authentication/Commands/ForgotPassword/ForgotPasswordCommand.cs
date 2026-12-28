using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.ForgotPassword;

[AuthKeyExempt]
public class ForgotPasswordCommand : BaseCommand<CommandResponse>
{
    public string Email { get; set; } = string.Empty;
}

public class ForgotPasswordCommandValidator : AbstractValidator<ForgotPasswordCommand>
{
    public ForgotPasswordCommandValidator()
    {
        RuleFor(e => e.Email).NotEmpty().EmailAddress().MaximumLength(256);
    }
}