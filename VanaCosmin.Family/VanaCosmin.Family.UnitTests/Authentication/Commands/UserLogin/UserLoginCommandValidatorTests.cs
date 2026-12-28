using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.UserLogin;

[TestClass]
public class UserLoginCommandValidatorTests
{
    private readonly UserLoginCommandValidator _validator = new();

    [TestMethod]
    public async Task Valid_command_passes()
    {
        var result = await _validator.ValidateAsync(new UserLoginCommand { Email = "ana@example.com", Password = "secret" });

        Assert.IsTrue(result.IsValid);
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("not-an-email")]
    public async Task Invalid_email_fails(string email)
    {
        var result = await _validator.ValidateAsync(new UserLoginCommand { Email = email, Password = "secret" });

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(UserLoginCommand.Email)));
    }

    [TestMethod]
    public async Task Empty_password_fails()
    {
        var result = await _validator.ValidateAsync(new UserLoginCommand { Email = "ana@example.com", Password = "" });

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(UserLoginCommand.Password)));
    }
}