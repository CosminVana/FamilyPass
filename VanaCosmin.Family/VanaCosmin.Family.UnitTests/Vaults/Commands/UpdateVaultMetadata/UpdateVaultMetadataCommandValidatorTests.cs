using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMetadata;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Vaults.Commands.UpdateVaultMetadata;

[TestClass]
public sealed class UpdateVaultMetadataCommandValidatorTests
{
    private readonly UpdateVaultMetadataCommandValidator _validator = new();

    private static UpdateVaultMetadataCommand Valid() => new()
    {
        Id = Guid.NewGuid(),
        Metadata = new VaultMetadataUpdateDto
        {
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            KeyVersion = 1,
            RowVersion = new byte[VaultErrors.RowVersionLength],
        },
    };

    private async Task<string[]> ErrorsAsync(UpdateVaultMetadataCommand command) =>
        [.. (await _validator.ValidateAsync(command)).Errors.Select(e => e.PropertyName)];

    [TestMethod]
    public async Task New_metadata_passes()
    {
        Assert.IsEmpty(await ErrorsAsync(Valid()));
    }

    [TestMethod]
    public async Task The_vault_id_is_required()
    {
        var command = Valid();
        command.Id = Guid.Empty;
        CollectionAssert.Contains(await ErrorsAsync(command), "Id");
    }

    [TestMethod]
    public async Task Metadata_must_be_a_blob_of_at_most_4_KiB()
    {
        var command = Valid();
        command.Metadata = command.Metadata with { EncryptedMetadata = CryptoBlobFactory.OfTotalLength(VaultErrors.MaxEncryptedMetadataLength + 1) };
        CollectionAssert.Contains(await ErrorsAsync(command), "Metadata.EncryptedMetadata");
    }

    [TestMethod]
    public async Task The_key_version_must_be_positive()
    {
        var command = Valid();
        command.Metadata = command.Metadata with { KeyVersion = 0 };
        CollectionAssert.Contains(await ErrorsAsync(command), "Metadata.KeyVersion");
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(7)]
    [DataRow(9)]
    public async Task The_row_version_must_have_8_bytes(int length)
    {
        var command = Valid();
        command.Metadata = command.Metadata with { RowVersion = new byte[length] };
        CollectionAssert.Contains(await ErrorsAsync(command), "Metadata.RowVersion");
    }
}