using VanaCosmin.Family.Application.Items.Commands.CreateItem;
using VanaCosmin.Family.Application.Items.Commands.SetItemFavorite;
using VanaCosmin.Family.Application.Items.Commands.UpdateItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Items;

[TestClass]
public class ItemCommandValidatorTests
{
    private static CreateItemCommand ValidCreate() => new()
    {
        VaultId = Guid.NewGuid(),
        Item = new ItemWriteDto
        {
            Id = Guid.NewGuid(),
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
        },
    };

    private static UpdateItemCommand ValidUpdate() => new()
    {
        VaultId = Guid.NewGuid(),
        Id = Guid.NewGuid(),
        Item = new ItemUpdateDto
        {
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 2,
            RowVersion = new byte[8],
        },
    };

    private static void AssertFails(FluentValidation.Results.ValidationResult result, string property) =>
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == property), $"expected an error on {property}: {string.Join("; ", result.Errors.Select(e => e.PropertyName))}");

    [TestMethod]
    public void A_valid_create_passes() => Assert.IsTrue(new CreateItemCommandValidator().Validate(ValidCreate()).IsValid);

    [TestMethod]
    public void A_favorite_needs_the_vault_and_item_ids()
    {
        var validator = new SetItemFavoriteCommandValidator();

        Assert.IsTrue(validator.Validate(new SetItemFavoriteCommand { VaultId = Guid.NewGuid(), Id = Guid.NewGuid(), IsFavorite = true }).IsValid);
        Assert.IsTrue(validator.Validate(new SetItemFavoriteCommand { VaultId = Guid.NewGuid(), Id = Guid.NewGuid(), IsFavorite = false }).IsValid);
        var result = validator.Validate(new SetItemFavoriteCommand());
        CollectionAssert.AreEquivalent(new[] { "VaultId", "Id" }, result.Errors.Select(e => e.PropertyName).ToArray());
    }

    [TestMethod]
    public void A_valid_update_passes() => Assert.IsTrue(new UpdateItemCommandValidator().Validate(ValidUpdate()).IsValid);

    [TestMethod]
    public void Create_needs_ids()
    {
        var command = ValidCreate();
        command.VaultId = Guid.Empty;
        command.Item = command.Item with { Id = Guid.Empty };

        var result = new CreateItemCommandValidator().Validate(command);

        AssertFails(result, nameof(CreateItemCommand.VaultId));
        AssertFails(result, "Item.Id");
    }

    [TestMethod]
    public void Create_refuses_a_missing_body()
    {
        var command = ValidCreate();
        command.Item = null!;

        AssertFails(new CreateItemCommandValidator().Validate(command), nameof(CreateItemCommand.Item));
    }

    [TestMethod]
    [DataRow(72)]
    [DataRow(74)]
    [DataRow(0)]
    public void The_item_key_must_be_exactly_a_wrapped_key(int length)
    {
        var command = ValidCreate();
        command.Item = command.Item with { EncryptedItemKey = CryptoBlobFactory.OfTotalLength(Math.Max(length, 1)) };
        if (length == 0)
            command.Item = command.Item with { EncryptedItemKey = [] };

        AssertFails(new CreateItemCommandValidator().Validate(command), "Item.EncryptedItemKey");
    }

    [TestMethod]
    public void The_item_key_needs_the_current_format_version()
    {
        var command = ValidCreate();
        command.Item = command.Item with { EncryptedItemKey = CryptoBlobFactory.WrappedKey(version: 0x02) };

        AssertFails(new CreateItemCommandValidator().Validate(command), "Item.EncryptedItemKey");
    }

    [TestMethod]
    public void Create_needs_a_positive_key_version_and_a_real_folder_id()
    {
        var command = ValidCreate();
        command.Item = command.Item with { ItemKeyVaultKeyVersion = 0, FolderId = Guid.Empty };

        var result = new CreateItemCommandValidator().Validate(command);

        AssertFails(result, "Item.ItemKeyVaultKeyVersion");
        AssertFails(result, "Item.FolderId");
    }

    [TestMethod]
    public void A_folder_is_optional_and_its_vault_is_checked_by_the_handler()
    {
        var create = ValidCreate();
        create.Item = create.Item with { FolderId = Guid.NewGuid() };
        var update = ValidUpdate();
        update.Item = update.Item with { FolderId = Guid.NewGuid() };

        Assert.IsTrue(new CreateItemCommandValidator().Validate(create).IsValid);
        Assert.IsTrue(new UpdateItemCommandValidator().Validate(update).IsValid);

        update.Item = update.Item with { FolderId = Guid.Empty };
        AssertFails(new UpdateItemCommandValidator().Validate(update), "Item.FolderId");
    }

    [TestMethod]
    public void The_payload_may_be_64_KiB_but_not_more()
    {
        var create = ValidCreate();
        create.Item = create.Item with { EncryptedPayload = CryptoBlobFactory.OfTotalLength(CryptoBlob.DefaultMaxPayloadLength) };
        Assert.IsTrue(new CreateItemCommandValidator().Validate(create).IsValid);

        create.Item = create.Item with { EncryptedPayload = CryptoBlobFactory.OfTotalLength(CryptoBlob.DefaultMaxPayloadLength + 1) };
        AssertFails(new CreateItemCommandValidator().Validate(create), "Item.EncryptedPayload");

        var update = ValidUpdate();
        update.Item = update.Item with { EncryptedPayload = CryptoBlobFactory.OfTotalLength(CryptoBlob.DefaultMaxPayloadLength + 1) };
        AssertFails(new UpdateItemCommandValidator().Validate(update), "Item.EncryptedPayload");
    }

    [TestMethod]
    public void The_payload_must_be_a_blob_in_the_current_format()
    {
        var create = ValidCreate();
        create.Item = create.Item with { EncryptedPayload = CryptoBlobFactory.Create(10, version: 0x02) };
        AssertFails(new CreateItemCommandValidator().Validate(create), "Item.EncryptedPayload");

        create.Item = create.Item with { EncryptedPayload = [] };
        AssertFails(new CreateItemCommandValidator().Validate(create), "Item.EncryptedPayload");

        var update = ValidUpdate();
        update.Item = update.Item with { EncryptedPayload = CryptoBlobFactory.OfTotalLength(CryptoBlob.MinLength - 1) };
        AssertFails(new UpdateItemCommandValidator().Validate(update), "Item.EncryptedPayload");
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(1)]
    [DataRow(-3)]
    public void An_edit_produces_at_least_revision_2(int revision)
    {
        var command = ValidUpdate();
        command.Item = command.Item with { Revision = revision };

        AssertFails(new UpdateItemCommandValidator().Validate(command), "Item.Revision");
    }

    [TestMethod]
    public void An_edit_needs_the_row_version_it_is_based_on()
    {
        var command = ValidUpdate();
        command.Item = command.Item with { RowVersion = [] };
        AssertFails(new UpdateItemCommandValidator().Validate(command), "Item.RowVersion");

        command.Item = command.Item with { RowVersion = new byte[9] };
        AssertFails(new UpdateItemCommandValidator().Validate(command), "Item.RowVersion");
    }

    [TestMethod]
    public void An_edit_needs_ids_and_a_body()
    {
        var command = ValidUpdate();
        command.VaultId = Guid.Empty;
        command.Id = Guid.Empty;
        command.Item = null!;

        var result = new UpdateItemCommandValidator().Validate(command);

        AssertFails(result, nameof(UpdateItemCommand.VaultId));
        AssertFails(result, nameof(UpdateItemCommand.Id));
        AssertFails(result, nameof(UpdateItemCommand.Item));
    }
}