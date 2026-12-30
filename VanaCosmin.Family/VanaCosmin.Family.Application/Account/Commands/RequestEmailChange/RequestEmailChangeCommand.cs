using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.RequestEmailChange;

[RequiresStepUp]
[SendsEmail(EmailKind.EmailChange)]
public class RequestEmailChangeCommand : BaseCommand<CommandResponse<AccountDto>?>
{
    public EmailChangeDto Change { get; set; } = new();
}

public class RequestEmailChangeCommandValidator : AbstractValidator<RequestEmailChangeCommand>
{
    public RequestEmailChangeCommandValidator()
    {
        RuleFor(e => e.Change).NotNull();
        RuleFor(e => e.Change.NewEmail)
            .NotEmpty().EmailAddress().MaximumLength(256)
            .WithMessage(AccountErrors.NewEmail)
            .When(e => e.Change is not null);
    }
}