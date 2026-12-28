using FluentValidation;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.RefreshSession;

[AuthKeyExempt]
public class RefreshSessionCommand : BaseCommand<CommandResponse<AuthenticationResultDto>>
{
    public string RefreshToken { get; set; } = string.Empty;
}

public class RefreshSessionCommandValidator : AbstractValidator<RefreshSessionCommand>
{
    public RefreshSessionCommandValidator()
    {
        RuleFor(e => e.RefreshToken).NotEmpty();
    }
}