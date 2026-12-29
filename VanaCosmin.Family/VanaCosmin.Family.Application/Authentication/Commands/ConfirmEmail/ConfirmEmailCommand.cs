using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.ConfirmEmail;

[AuthKeyExempt]
public class ConfirmEmailCommand : BaseCommand<CommandResponse>
{
    public Guid UserId { get; set; }
    public string Token { get; set; } = string.Empty;
    public string LoginPassword { get; set; } = string.Empty;
}

public class ConfirmEmailCommandValidator : AbstractValidator<ConfirmEmailCommand>
{
    public ConfirmEmailCommandValidator()
    {
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Token).NotEmpty().MaximumLength(2048);
        RuleFor(e => e.LoginPassword).NotEmpty();
    }
}