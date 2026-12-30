using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.TransferFamilyOwnership;

[RequiresStepUp]
[SendsEmail(EmailKind.Notification)]
public class TransferFamilyOwnershipCommand : BaseCommand<CommandResponse?>
{
    public Guid FamilyId { get; set; }
    public TransferFamilyOwnershipDto Transfer { get; set; } = new();
}

public class TransferFamilyOwnershipCommandValidator : AbstractValidator<TransferFamilyOwnershipCommand>
{
    public TransferFamilyOwnershipCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.Transfer).NotNull();
        RuleFor(e => e.Transfer.NewOwnerId).NotEmpty().When(e => e.Transfer is not null);
    }
}