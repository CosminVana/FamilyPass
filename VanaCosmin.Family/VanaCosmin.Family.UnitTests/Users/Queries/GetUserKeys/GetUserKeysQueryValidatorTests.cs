using VanaCosmin.Family.Application.Users.Queries.GetUserKeys;

namespace VanaCosmin.Family.UnitTests.Users.Queries.GetUserKeys;

[TestClass]
public sealed class GetUserKeysQueryValidatorTests
{
    private readonly GetUserKeysQueryValidator _validator = new();

    [TestMethod]
    public async Task A_user_id_passes()
    {
        Assert.IsTrue((await _validator.ValidateAsync(new GetUserKeysQuery { UserId = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task An_empty_user_id_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new GetUserKeysQuery())).IsValid);
    }
}