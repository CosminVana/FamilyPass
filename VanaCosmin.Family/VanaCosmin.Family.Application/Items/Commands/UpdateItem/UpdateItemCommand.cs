using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Items.Commands.UpdateItem;

public class UpdateItemCommand : BaseCommand<CommandResponse<ItemDto>?>
{
    public Guid VaultId { get; set; }
    public Guid Id { get; set; }
    public ItemUpdateDto Item { get; set; } = new();
}

public class UpdateItemCommandValidator : AbstractValidator<UpdateItemCommand>
{
    public const int RowVersionLength = 8;

    public UpdateItemCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.Item).NotNull().SetValidator(new ItemUpdateDtoValidator());
    }
}

public class ItemUpdateDtoValidator : AbstractValidator<ItemUpdateDto>
{
    public ItemUpdateDtoValidator()
    {
        RuleFor(e => e.EncryptedPayload)
            .Must(payload => payload is not null && CryptoBlob.IsValidPayload(payload))
            .WithMessage($"The payload must be an encrypted blob of at most {CryptoBlob.DefaultMaxPayloadLength} bytes.");
        RuleFor(e => e.Revision).GreaterThanOrEqualTo(2);
        RuleFor(e => e.RowVersion)
            .Must(version => version is not null && version.Length == UpdateItemCommandValidator.RowVersionLength)
            .WithMessage("The row version is required.");
        RuleFor(e => e.FolderId).Must(id => id != Guid.Empty).WithMessage(ItemErrors.NoFolder);
    }
}