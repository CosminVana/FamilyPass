using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.CreateVault;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Vaults.Commands.CreateVault;

[TestClass]
public sealed class CreateVaultCommandValidatorTests
{
    private readonly CreateVaultCommandValidator _validator = new();

    private static CreateVaultDto Valid() => new()
    {
        Id = Guid.NewGuid(),
        Type = VaultType.Shared,
        EncryptedMetadata = CryptoBlobFactory.Create(256),
        EncryptedRoster = CryptoBlobFactory.Create(256),
        RosterVersion = 1,
        OwnVaultKey = CryptoBlobFactory.WrappedKey(),
    };

    private async Task<string[]> ErrorsAsync(CreateVaultDto dto) =>
        [.. (await _validator.ValidateAsync(new CreateVaultCommand { Vault = dto })).Errors.Select(e => e.PropertyName)];

    [TestMethod]
    public async Task A_shared_vault_passes()
    {
        Assert.IsEmpty(await ErrorsAsync(Valid()));
    }

    [TestMethod]
    public async Task A_personal_vault_is_not_created_here()
    {
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { Type = VaultType.Personal }), "Vault.Type");
    }

    [TestMethod]
    public async Task A_family_vault_needs_its_family_and_only_a_family_vault_has_one()
    {
        Assert.IsEmpty(await ErrorsAsync(Valid() with { Type = VaultType.Family, FamilyId = Guid.NewGuid() }));
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { Type = VaultType.Family }), "Vault.FamilyId");
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { Type = VaultType.Family, FamilyId = Guid.Empty }), "Vault.FamilyId");
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { FamilyId = Guid.NewGuid() }), "Vault.FamilyId");
    }

    [TestMethod]
    public async Task The_id_is_required()
    {
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { Id = Guid.Empty }), "Vault.Id");
    }

    [TestMethod]
    public async Task Metadata_must_be_a_blob_of_at_most_4_KiB()
    {
        Assert.IsEmpty(await ErrorsAsync(Valid() with { EncryptedMetadata = CryptoBlobFactory.OfTotalLength(VaultErrors.MaxEncryptedMetadataLength) }));
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { EncryptedMetadata = CryptoBlobFactory.OfTotalLength(VaultErrors.MaxEncryptedMetadataLength + 1) }), "Vault.EncryptedMetadata");
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { EncryptedMetadata = CryptoBlobFactory.Create(256, version: 2) }), "Vault.EncryptedMetadata");
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { EncryptedMetadata = [1, 2, 3] }), "Vault.EncryptedMetadata");
    }

    [TestMethod]
    public async Task The_roster_must_be_a_blob_of_at_most_64_KiB()
    {
        Assert.IsEmpty(await ErrorsAsync(Valid() with { EncryptedRoster = CryptoBlobFactory.OfTotalLength(VaultErrors.MaxEncryptedRosterLength) }));
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { EncryptedRoster = CryptoBlobFactory.OfTotalLength(VaultErrors.MaxEncryptedRosterLength + 1) }), "Vault.EncryptedRoster");
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { EncryptedRoster = [] }), "Vault.EncryptedRoster");
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(2)]
    public async Task The_roster_starts_at_version_1(int version)
    {
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { RosterVersion = version }), "Vault.RosterVersion");
    }

    [TestMethod]
    [DataRow(72)]
    [DataRow(74)]
    [DataRow(100)]
    public async Task The_own_key_must_be_a_73_byte_wrapped_key(int length)
    {
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { OwnVaultKey = CryptoBlobFactory.OfTotalLength(length) }), "Vault.OwnVaultKey");
    }

    [TestMethod]
    public async Task The_own_key_needs_the_current_format_version()
    {
        CollectionAssert.Contains(await ErrorsAsync(Valid() with { OwnVaultKey = CryptoBlobFactory.WrappedKey(version: 2) }), "Vault.OwnVaultKey");
    }

    [TestMethod]
    public async Task A_missing_body_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new CreateVaultCommand { Vault = null! })).IsValid);
    }
}