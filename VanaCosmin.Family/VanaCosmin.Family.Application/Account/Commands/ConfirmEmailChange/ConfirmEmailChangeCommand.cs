using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.ConfirmEmailChange;

[SendsEmail(EmailKind.Notification)]
public class ConfirmEmailChangeCommand : BaseCommand<CommandResponse<AccountDto>?>
{
    public ConfirmEmailChangeDto Confirmation { get; set; } = new();
}

public class ConfirmEmailChangeCommandValidator : AbstractValidator<ConfirmEmailChangeCommand>
{
    public ConfirmEmailChangeCommandValidator()
    {
        RuleFor(e => e.Confirmation).NotNull();
        RuleFor(e => e.Confirmation.Email).NotEmpty().MaximumLength(256).When(e => e.Confirmation is not null);
        RuleFor(e => e.Confirmation.Token).NotEmpty().MaximumLength(2048).When(e => e.Confirmation is not null);
    }
}