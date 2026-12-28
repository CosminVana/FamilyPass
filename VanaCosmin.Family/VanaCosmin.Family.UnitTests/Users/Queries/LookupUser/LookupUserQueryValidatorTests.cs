using VanaCosmin.Family.Application.Users.Queries.LookupUser;

namespace VanaCosmin.Family.UnitTests.Users.Queries.LookupUser;

[TestClass]
public sealed class LookupUserQueryValidatorTests
{
    private readonly LookupUserQueryValidator _validator = new();

    [TestMethod]
    [DataRow("bob@example.com")]
    [DataRow("Bob.Vana+family@example.co.uk")]
    public async Task An_email_passes(string email)
    {
        Assert.IsTrue((await _validator.ValidateAsync(new LookupUserQuery { Email = email })).IsValid);
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("bob")]
    [DataRow("@example.com")]
    public async Task Anything_but_an_email_fails(string email)
    {
        var result = await _validator.ValidateAsync(new LookupUserQuery { Email = email });

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(LookupUserQuery.Email)));
    }

    [TestMethod]
    public async Task An_email_longer_than_256_characters_fails()
    {
        var email = new string('a', 245) + "@example.com";

        Assert.IsFalse((await _validator.ValidateAsync(new LookupUserQuery { Email = email })).IsValid);
    }
}