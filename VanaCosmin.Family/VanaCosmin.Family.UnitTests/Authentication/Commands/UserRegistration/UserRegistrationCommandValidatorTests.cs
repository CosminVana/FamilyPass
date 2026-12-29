using System.Security.Cryptography;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.UserRegistration;

[TestClass]
public class UserRegistrationCommandValidatorTests
{
    private readonly UserRegistrationCommandValidator _validator = new();

    private async Task<string[]> ErrorsFor(UserRegistrationCommand command) =>
        [.. (await _validator.ValidateAsync(command)).Errors.Select(e => e.PropertyName)];

    private static UserRegistrationCommand WithBundle(Func<KeyBundleDto, KeyBundleDto> change)
    {
        var command = TestRegistration.Command();
        command.KeyBundle = change(command.KeyBundle);
        return command;
    }

    private static UserRegistrationCommand WithVault(Func<PersonalVaultDto, PersonalVaultDto> change) =>
        WithBundle(b => b with { PersonalVault = change(b.PersonalVault) });

    [TestMethod]
    public async Task A_complete_request_passes()
    {
        Assert.IsEmpty(await ErrorsFor(TestRegistration.Command()));
    }

    [TestMethod]
    public async Task Eleven_character_login_password_fails()
    {
        CollectionAssert.Contains(await ErrorsFor(TestRegistration.Command(loginPassword: "12345678901")), nameof(UserRegistrationCommand.LoginPassword));
    }

    [TestMethod]
    public async Task Twelve_character_login_password_without_composition_rules_passes()
    {
        Assert.IsEmpty(await ErrorsFor(TestRegistration.Command(loginPassword: "aaaaaaaaaaab")));
    }

    [TestMethod]
    public async Task Invalid_email_fails()
    {
        CollectionAssert.Contains(await ErrorsFor(TestRegistration.Command(email: "nope")), nameof(UserRegistrationCommand.Email));
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(31)]
    [DataRow(33)]
    public async Task Auth_key_must_be_32_bytes(int length)
    {
        var command = TestRegistration.Command();
        command.AuthKey = RandomNumberGenerator.GetBytes(length);

        CollectionAssert.Contains(await ErrorsFor(command), nameof(UserRegistrationCommand.AuthKey));
    }

    [TestMethod]
    public async Task Missing_key_bundle_fails()
    {
        var command = TestRegistration.Command();
        command.KeyBundle = null!;

        CollectionAssert.Contains(await ErrorsFor(command), nameof(UserRegistrationCommand.KeyBundle));
    }

    [TestMethod]
    [DataRow(19 * 1024, true)]
    [DataRow(64 * 1024, true)]
    [DataRow(512 * 1024, true)]
    [DataRow(19 * 1024 - 1024, false)]
    [DataRow(19 * 1024 - 1, false)]
    [DataRow(512 * 1024 + 1024, false)]
    [DataRow(64 * 1024 + 1, false)]
    public async Task Kdf_memory_must_be_whole_MiB_between_19_and_512(int memoryKiB, bool valid)
    {
        var errors = await ErrorsFor(WithBundle(b => b with { KdfMemoryKiB = memoryKiB }));

        Assert.AreEqual(!valid, errors.Contains("KeyBundle.KdfMemoryKiB"));
    }

    [TestMethod]
    [DataRow(1, false)]
    [DataRow(2, true)]
    [DataRow(10, true)]
    [DataRow(11, false)]
    public async Task Kdf_iterations_must_be_between_2_and_10(int iterations, bool valid)
    {
        var errors = await ErrorsFor(WithBundle(b => b with { KdfIterations = iterations }));

        Assert.AreEqual(!valid, errors.Contains("KeyBundle.KdfIterations"));
    }

    [TestMethod]
    [DataRow(15)]
    [DataRow(17)]
    public async Task Salt_must_be_16_bytes(int length)
    {
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { KdfSalt = RandomNumberGenerator.GetBytes(length) })), "KeyBundle.KdfSalt");
    }

    [TestMethod]
    public async Task Empty_identifiers_fail()
    {
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { UserId = Guid.Empty })), "KeyBundle.UserId");
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { Id = Guid.Empty })), "KeyBundle.PersonalVault.Id");
    }

    private static IEnumerable<object[]> WrappedKeyFields() =>
    [
        ["KeyBundle.EncryptedAccountKey", (Func<KeyBundleDto, byte[], KeyBundleDto>)((b, v) => b with { EncryptedAccountKey = v })],
        ["KeyBundle.EncryptedPrivateEncryptionKey", (Func<KeyBundleDto, byte[], KeyBundleDto>)((b, v) => b with { EncryptedPrivateEncryptionKey = v })],
        ["KeyBundle.EncryptedPrivateSigningKey", (Func<KeyBundleDto, byte[], KeyBundleDto>)((b, v) => b with { EncryptedPrivateSigningKey = v })],
        ["KeyBundle.PersonalVault.EncryptedVaultKey", (Func<KeyBundleDto, byte[], KeyBundleDto>)((b, v) => b with { PersonalVault = b.PersonalVault with { EncryptedVaultKey = v } })],
    ];

    [TestMethod]
    [DynamicData(nameof(WrappedKeyFields))]
    public async Task Wrapped_keys_must_be_73_bytes_with_the_current_version(string property, Func<KeyBundleDto, byte[], KeyBundleDto> set)
    {
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => set(b, CryptoBlobFactory.OfTotalLength(72)))), property);
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => set(b, CryptoBlobFactory.OfTotalLength(74)))), property);
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => set(b, CryptoBlobFactory.WrappedKey(version: 0x02)))), property);
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => set(b, null!))), property);
        CollectionAssert.DoesNotContain(await ErrorsFor(WithBundle(b => set(b, CryptoBlobFactory.WrappedKey()))), property);
    }

    [TestMethod]
    public async Task Contacts_must_be_an_encrypted_blob()
    {
        const string property = "KeyBundle.EncryptedContacts";
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { EncryptedContacts = null! })), property);
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { EncryptedContacts = [] })), property);
        CollectionAssert.Contains(
            await ErrorsFor(WithBundle(b => b with { EncryptedContacts = CryptoBlobFactory.OfTotalLength(CryptoBlob.DefaultMaxPayloadLength + 1) })),
            property);
        CollectionAssert.DoesNotContain(await ErrorsFor(WithBundle(b => b with { EncryptedContacts = CryptoBlobFactory.Create(256) })), property);
    }

    [TestMethod]
    public async Task Public_keys_must_be_32_bytes()
    {
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { PublicEncryptionKey = new byte[31] })), "KeyBundle.PublicEncryptionKey");
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { PublicSigningKey = new byte[33] })), "KeyBundle.PublicSigningKey");
    }

    [TestMethod]
    public async Task Signature_must_be_64_bytes()
    {
        CollectionAssert.Contains(await ErrorsFor(WithBundle(b => b with { PublicKeySignature = new byte[63] })), "KeyBundle.PublicKeySignature");
    }

    [TestMethod]
    public async Task Self_signature_must_verify()
    {
        var command = TestRegistration.Command();
        command.KeyBundle.PublicKeySignature[0] ^= 0x01;

        var result = await _validator.ValidateAsync(command);

        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "KeyBundle.PublicKeySignature"
            && e.ErrorMessage == UserRegistrationCommandValidator.InvalidSignature));
    }

    [TestMethod]
    public async Task Self_signature_covers_the_user_id_and_both_public_keys()
    {
        var otherUser = await ErrorsFor(WithBundle(b => b with { UserId = Guid.NewGuid() }));
        var otherEncryptionKey = await ErrorsFor(WithBundle(b => b with { PublicEncryptionKey = RandomNumberGenerator.GetBytes(32) }));
        var otherSigner = TestRegistration.Bundle(Guid.NewGuid(), Guid.NewGuid());
        var otherSigningKey = await ErrorsFor(WithBundle(b => b with { PublicSigningKey = otherSigner.PublicSigningKey }));

        CollectionAssert.Contains(otherUser, "KeyBundle.PublicKeySignature");
        CollectionAssert.Contains(otherEncryptionKey, "KeyBundle.PublicKeySignature");
        CollectionAssert.Contains(otherSigningKey, "KeyBundle.PublicKeySignature");
    }

    [TestMethod]
    public async Task Metadata_is_an_encrypted_blob_of_at_most_4_KiB()
    {
        Assert.IsEmpty(await ErrorsFor(WithVault(v => v with { EncryptedMetadata = CryptoBlobFactory.OfTotalLength(UserRegistrationCommandValidator.MaxMetadataLength) })));
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { EncryptedMetadata = CryptoBlobFactory.OfTotalLength(UserRegistrationCommandValidator.MaxMetadataLength + 1) })), "KeyBundle.PersonalVault.EncryptedMetadata");
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { EncryptedMetadata = CryptoBlobFactory.Create(16, version: 0x00) })), "KeyBundle.PersonalVault.EncryptedMetadata");
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { EncryptedMetadata = new byte[40] })), "KeyBundle.PersonalVault.EncryptedMetadata");
    }

    [TestMethod]
    public async Task Roster_is_an_encrypted_blob_of_at_most_64_KiB()
    {
        Assert.IsEmpty(await ErrorsFor(WithVault(v => v with { EncryptedRoster = CryptoBlobFactory.OfTotalLength(64 * 1024) })));
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { EncryptedRoster = CryptoBlobFactory.OfTotalLength(64 * 1024 + 1) })), "KeyBundle.PersonalVault.EncryptedRoster");
        CollectionAssert.Contains(await ErrorsFor(WithVault(v => v with { EncryptedRoster = null! })), "KeyBundle.PersonalVault.EncryptedRoster");
    }
}