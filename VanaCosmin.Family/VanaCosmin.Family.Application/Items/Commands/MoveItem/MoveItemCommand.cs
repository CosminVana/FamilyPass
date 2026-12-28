using FluentValidation;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Items.Commands.MoveItem;

public class MoveItemCommand : BaseCommand<CommandResponse<ItemDto>?>
{
    public Guid Id { get; set; }
    public ItemMoveDto Move { get; set; } = new();
}

public class MoveItemCommandValidator : AbstractValidator<MoveItemCommand>
{
    public MoveItemCommandValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
        RuleFor(e => e.Move).NotNull();
        When(e => e.Move is not null, () =>
        {
            RuleFor(e => e.Move.TargetVaultId).NotEmpty();
            RuleFor(e => e.Move.FolderId).Must(id => id != Guid.Empty).WithMessage(ItemErrors.NoFolder);
            RuleFor(e => e.Move.Revision).GreaterThan(0);
            RuleFor(e => e.Move.EncryptedItemKey)
                .Must(key => key is not null && CryptoBlob.IsValidWrappedKey(key))
                .WithMessage("The item key must be a wrapped 32-byte key (73 bytes).");
            RuleFor(e => e.Move.ItemKeyVaultKeyVersion).GreaterThan(0);
            RuleFor(e => e.Move.EncryptedPayload)
                .Must(payload => payload is not null && CryptoBlob.IsValidPayload(payload))
                .WithMessage($"The payload must be an encrypted blob of at most {CryptoBlob.DefaultMaxPayloadLength} bytes.");
        });
    }
}