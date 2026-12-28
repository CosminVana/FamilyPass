using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Commands.DeleteAccount;

[AuthKeyExempt]
[RequiresStepUp]
public class DeleteAccountCommand : BaseCommand<CommandResponse<AccountDeletionBlockersDto>?>;