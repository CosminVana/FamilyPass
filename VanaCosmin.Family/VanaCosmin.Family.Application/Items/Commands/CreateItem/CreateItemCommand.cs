using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Items.Commands.CreateItem;

public class CreateItemCommand : BaseCommand<CommandResponse<ItemDto>?>
{
    public Guid VaultId { get; set; }
    public ItemWriteDto Item { get; set; } = new();
}

public class CreateItemCommandValidator : AbstractValidator<CreateItemCommand>
{
    public CreateItemCommandValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Item).NotNull().SetValidator(new ItemWriteDtoValidator());
    }
}

public class ItemWriteDtoValidator : AbstractValidator<ItemWriteDto>
{
    public ItemWriteDtoValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.FolderId).Must(id => id != Guid.Empty).WithMessage(ItemErrors.NoFolder);
        RuleFor(e => e.EncryptedItemKey)
            .Must(key => key is not null && CryptoBlob.IsValidWrappedKey(key))
            .WithMessage("The item key must be a wrapped 32-byte key (73 bytes).");
        RuleFor(e => e.ItemKeyVaultKeyVersion).GreaterThan(0);
        RuleFor(e => e.EncryptedPayload)
            .Must(payload => payload is not null && CryptoBlob.IsValidPayload(payload))
            .WithMessage($"The payload must be an encrypted blob of at most {CryptoBlob.DefaultMaxPayloadLength} bytes.");
    }
}