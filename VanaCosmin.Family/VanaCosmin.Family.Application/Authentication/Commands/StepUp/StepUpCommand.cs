using FluentValidation;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.StepUp;

[AuthKeyExempt]
public class StepUpCommand : BaseCommand<CommandResponse<TokenDto>>
{
    public string Password { get; set; } = string.Empty;
}

public class StepUpCommandValidator : AbstractValidator<StepUpCommand>
{
    public StepUpCommandValidator()
    {
        RuleFor(e => e.Password).NotEmpty();
    }
}