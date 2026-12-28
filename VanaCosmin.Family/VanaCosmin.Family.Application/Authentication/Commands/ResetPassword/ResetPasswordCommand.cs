using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Constants;

namespace VanaCosmin.Family.Application.Authentication.Commands.ResetPassword;

[AuthKeyExempt]
public class ResetPasswordCommand : BaseCommand<CommandResponse>
{
    public Guid UserId { get; set; }
    public string Token { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public class ResetPasswordCommandValidator : AbstractValidator<ResetPasswordCommand>
{
    public ResetPasswordCommandValidator()
    {
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Token).NotEmpty().MaximumLength(2048);
        RuleFor(e => e.NewPassword).NotEmpty().MinimumLength(PasswordPolicy.MinimumLength);
    }
}