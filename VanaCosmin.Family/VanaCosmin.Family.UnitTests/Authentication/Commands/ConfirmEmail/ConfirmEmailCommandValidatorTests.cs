using VanaCosmin.Family.Application.Authentication.Commands.ConfirmEmail;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.ConfirmEmail;

[TestClass]
public class ConfirmEmailCommandValidatorTests
{
    private readonly ConfirmEmailCommandValidator _validator = new();

    [TestMethod]
    public async Task User_token_and_password_pass() =>
        Assert.IsTrue((await _validator.ValidateAsync(new ConfirmEmailCommand { UserId = Guid.NewGuid(), Token = "abc", LoginPassword = "password" })).IsValid);

    [TestMethod]
    public async Task A_missing_user_fails() =>
        Assert.IsFalse((await _validator.ValidateAsync(new ConfirmEmailCommand { Token = "abc", LoginPassword = "password" })).IsValid);

    [TestMethod]
    public async Task A_missing_or_oversized_token_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new ConfirmEmailCommand { UserId = Guid.NewGuid(), LoginPassword = "password" })).IsValid);
        Assert.IsFalse((await _validator.ValidateAsync(
            new ConfirmEmailCommand { UserId = Guid.NewGuid(), Token = new string('a', 2049), LoginPassword = "password" })).IsValid);
    }

    [TestMethod]
    public async Task A_missing_password_fails() =>
        Assert.IsFalse((await _validator.ValidateAsync(new ConfirmEmailCommand { UserId = Guid.NewGuid(), Token = "abc" })).IsValid);
}