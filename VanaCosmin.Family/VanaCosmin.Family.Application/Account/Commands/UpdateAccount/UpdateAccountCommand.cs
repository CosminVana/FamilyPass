using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.UpdateAccount;

public class UpdateAccountCommand : BaseCommand<CommandResponse<AccountDto>?>
{
    public UpdateAccountDto Account { get; set; } = new();
}

public class UpdateAccountCommandValidator : AbstractValidator<UpdateAccountCommand>
{
    public UpdateAccountCommandValidator()
    {
        RuleFor(e => e.Account).NotNull();
        RuleFor(e => e.Account.Name)
            .Must(name => name is null || name.Trim().Length <= AccountErrors.MaxNameLength)
            .WithMessage(AccountErrors.Name)
            .When(e => e.Account is not null);
    }
}