using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.RevokeSession;

public class RevokeSessionCommand : BaseCommand<CommandResponse?>
{
    public Guid SessionId { get; set; }
}

public class RevokeSessionCommandValidator : AbstractValidator<RevokeSessionCommand>
{
    public RevokeSessionCommandValidator()
    {
        RuleFor(e => e.SessionId).NotEmpty();
    }
}