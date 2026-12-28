using VanaCosmin.Family.Application.Account.Commands.UpdateContacts;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Account.Commands.UpdateContacts;

[TestClass]
public sealed class UpdateContactsCommandValidatorTests
{
    private readonly UpdateContactsCommandValidator _validator = new();

    private static UpdateContactsCommand Command(byte[]? blob = null, byte[]? rowVersion = null) => new()
    {
        Contacts = new ContactsWriteDto
        {
            EncryptedContacts = blob ?? CryptoBlobFactory.Create(256),
            ExpectedRowVersion = rowVersion ?? new byte[8],
        },
    };

    [TestMethod]
    public async Task An_encrypted_blob_with_a_row_version_passes()
    {
        Assert.IsTrue((await _validator.ValidateAsync(Command())).IsValid);
    }

    [TestMethod]
    public async Task A_blob_of_exactly_256_KiB_passes_and_one_byte_more_fails()
    {
        var largest = CryptoBlobFactory.OfTotalLength(UpdateContactsCommand.MaxEncryptedContactsLength);
        var tooLarge = CryptoBlobFactory.OfTotalLength(UpdateContactsCommand.MaxEncryptedContactsLength + 1);

        Assert.IsTrue((await _validator.ValidateAsync(Command(largest))).IsValid);
        var result = await _validator.ValidateAsync(Command(tooLarge));
        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "Contacts.EncryptedContacts"));
    }

    [TestMethod]
    public async Task A_blob_that_is_not_in_the_ciphertext_format_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(Command(CryptoBlobFactory.Create(64, version: 0x02)))).IsValid, "unknown version");
        Assert.IsFalse((await _validator.ValidateAsync(Command(new byte[CryptoBlobFactory.Overhead - 1]))).IsValid, "too short");
        Assert.IsFalse((await _validator.ValidateAsync(Command([]))).IsValid, "empty");
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(7)]
    [DataRow(9)]
    public async Task The_row_version_must_be_8_bytes(int length)
    {
        var result = await _validator.ValidateAsync(Command(rowVersion: new byte[length]));

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "Contacts.ExpectedRowVersion"));
    }

    [TestMethod]
    public async Task The_request_limit_leaves_room_for_the_largest_blob_in_base64()
    {
        var base64Length = Convert.ToBase64String(new byte[UpdateContactsCommand.MaxEncryptedContactsLength]).Length;

        Assert.IsGreaterThan(base64Length + 100, UpdateContactsCommand.MaxRequestBytes);
    }
}