using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.RevokeOtherSessions;

public class RevokeOtherSessionsCommand : BaseCommand<CommandResponse>
{
    public const string ExceptCurrent = "current";

    public string? Except { get; set; }
}

public class RevokeOtherSessionsCommandValidator : AbstractValidator<RevokeOtherSessionsCommand>
{
    public RevokeOtherSessionsCommandValidator()
    {
        RuleFor(e => e.Except)
            .Equal(RevokeOtherSessionsCommand.ExceptCurrent)
            .WithMessage($"Only except={RevokeOtherSessionsCommand.ExceptCurrent} is supported.");
    }
}