using VanaCosmin.Family.Application.Authentication.Commands.ForgotPassword;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.ForgotPassword;

[TestClass]
public class ForgotPasswordCommandValidatorTests
{
    private readonly ForgotPasswordCommandValidator _validator = new();

    [TestMethod]
    public async Task Valid_email_passes() =>
        Assert.IsTrue((await _validator.ValidateAsync(new ForgotPasswordCommand { Email = "ana@example.com" })).IsValid);

    [TestMethod]
    [DataRow("")]
    [DataRow("not-an-email")]
    public async Task Invalid_email_fails(string email) =>
        Assert.IsFalse((await _validator.ValidateAsync(new ForgotPasswordCommand { Email = email })).IsValid);
}