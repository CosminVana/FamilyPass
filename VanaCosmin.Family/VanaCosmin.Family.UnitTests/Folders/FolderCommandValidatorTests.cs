using VanaCosmin.Family.Application.Folders;
using VanaCosmin.Family.Application.Folders.Commands.CreateFolder;
using VanaCosmin.Family.Application.Folders.Commands.DeleteFolder;
using VanaCosmin.Family.Application.Folders.Commands.UpdateFolder;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Folders.Queries.GetFolders;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Folders;

[TestClass]
public class FolderCommandValidatorTests
{
    private static CreateFolderCommand ValidCreate() => new()
    {
        VaultId = Guid.NewGuid(),
        Folder = new FolderWriteDto
        {
            Id = Guid.NewGuid(),
            EncryptedName = CryptoBlobFactory.Create(256),
            KeyVersion = 1,
        },
    };

    private static UpdateFolderCommand ValidUpdate() => new()
    {
        VaultId = Guid.NewGuid(),
        Id = Guid.NewGuid(),
        Folder = new FolderUpdateDto
        {
            ParentFolderId = Guid.NewGuid(),
            EncryptedName = CryptoBlobFactory.Create(256),
            KeyVersion = 1,
            RowVersion = new byte[8],
        },
    };

    private static void AssertFails(FluentValidation.Results.ValidationResult result, string property) =>
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == property), $"expected an error on {property}: {string.Join("; ", result.Errors.Select(e => e.PropertyName))}");

    [TestMethod]
    public void Valid_commands_pass()
    {
        Assert.IsTrue(new CreateFolderCommandValidator().Validate(ValidCreate()).IsValid);
        Assert.IsTrue(new UpdateFolderCommandValidator().Validate(ValidUpdate()).IsValid);
        Assert.IsTrue(new DeleteFolderCommandValidator().Validate(new DeleteFolderCommand { VaultId = Guid.NewGuid(), Id = Guid.NewGuid() }).IsValid);
        Assert.IsTrue(new GetFoldersQueryValidator().Validate(new GetFoldersQuery { VaultId = Guid.NewGuid() }).IsValid);
    }

    [TestMethod]
    public void Ids_are_required()
    {
        var create = ValidCreate();
        create.VaultId = Guid.Empty;
        create.Folder = create.Folder with { Id = Guid.Empty };
        var createResult = new CreateFolderCommandValidator().Validate(create);
        AssertFails(createResult, nameof(CreateFolderCommand.VaultId));
        AssertFails(createResult, "Folder.Id");

        var update = ValidUpdate();
        update.VaultId = Guid.Empty;
        update.Id = Guid.Empty;
        var updateResult = new UpdateFolderCommandValidator().Validate(update);
        AssertFails(updateResult, nameof(UpdateFolderCommand.VaultId));
        AssertFails(updateResult, nameof(UpdateFolderCommand.Id));

        var deleteResult = new DeleteFolderCommandValidator().Validate(new DeleteFolderCommand());
        AssertFails(deleteResult, nameof(DeleteFolderCommand.VaultId));
        AssertFails(deleteResult, nameof(DeleteFolderCommand.Id));

        AssertFails(new GetFoldersQueryValidator().Validate(new GetFoldersQuery()), nameof(GetFoldersQuery.VaultId));
    }

    [TestMethod]
    public void A_missing_body_is_refused()
    {
        var create = ValidCreate();
        create.Folder = null!;
        var update = ValidUpdate();
        update.Folder = null!;

        AssertFails(new CreateFolderCommandValidator().Validate(create), nameof(CreateFolderCommand.Folder));
        AssertFails(new UpdateFolderCommandValidator().Validate(update), nameof(UpdateFolderCommand.Folder));
    }

    [TestMethod]
    public void A_folder_cannot_be_its_own_parent()
    {
        var create = ValidCreate();
        create.Folder = create.Folder with { ParentFolderId = create.Folder.Id };
        var update = ValidUpdate();
        update.Folder = update.Folder with { ParentFolderId = update.Id };

        AssertFails(new CreateFolderCommandValidator().Validate(create), "Folder.ParentFolderId");
        AssertFails(new UpdateFolderCommandValidator().Validate(update), "Folder.ParentFolderId");
    }

    [TestMethod]
    public void The_top_level_is_a_null_parent()
    {
        var create = ValidCreate();
        create.Folder = create.Folder with { ParentFolderId = null };
        var update = ValidUpdate();
        update.Folder = update.Folder with { ParentFolderId = null };

        Assert.IsTrue(new CreateFolderCommandValidator().Validate(create).IsValid);
        Assert.IsTrue(new UpdateFolderCommandValidator().Validate(update).IsValid);
    }

    [TestMethod]
    public void The_name_must_be_a_small_blob_in_the_current_format()
    {
        var create = ValidCreate();
        create.Folder = create.Folder with { EncryptedName = CryptoBlobFactory.OfTotalLength(FolderErrors.MaxEncryptedNameLength) };
        Assert.IsTrue(new CreateFolderCommandValidator().Validate(create).IsValid);

        foreach (var name in new[] { CryptoBlobFactory.OfTotalLength(FolderErrors.MaxEncryptedNameLength + 1), CryptoBlobFactory.Create(16, version: 0x02), Array.Empty<byte>() })
        {
            create.Folder = create.Folder with { EncryptedName = name };
            AssertFails(new CreateFolderCommandValidator().Validate(create), "Folder.EncryptedName");

            var update = ValidUpdate();
            update.Folder = update.Folder with { EncryptedName = name };
            AssertFails(new UpdateFolderCommandValidator().Validate(update), "Folder.EncryptedName");
        }
    }

    [TestMethod]
    public void The_key_version_must_be_positive()
    {
        var create = ValidCreate();
        create.Folder = create.Folder with { KeyVersion = 0 };
        var update = ValidUpdate();
        update.Folder = update.Folder with { KeyVersion = -1 };

        AssertFails(new CreateFolderCommandValidator().Validate(create), "Folder.KeyVersion");
        AssertFails(new UpdateFolderCommandValidator().Validate(update), "Folder.KeyVersion");
    }

    [TestMethod]
    public void An_update_needs_the_row_version_it_is_based_on()
    {
        var update = ValidUpdate();
        update.Folder = update.Folder with { RowVersion = [] };
        AssertFails(new UpdateFolderCommandValidator().Validate(update), "Folder.RowVersion");

        update.Folder = update.Folder with { RowVersion = new byte[7] };
        AssertFails(new UpdateFolderCommandValidator().Validate(update), "Folder.RowVersion");
    }
}