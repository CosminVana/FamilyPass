using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.ResendEmailConfirmation;

[AuthKeyExempt]
public class ResendEmailConfirmationCommand : BaseCommand<CommandResponse>
{
    public string Email { get; set; } = string.Empty;
}

public class ResendEmailConfirmationCommandValidator : AbstractValidator<ResendEmailConfirmationCommand>
{
    public ResendEmailConfirmationCommandValidator()
    {
        RuleFor(e => e.Email).NotEmpty().EmailAddress().MaximumLength(256);
    }
}