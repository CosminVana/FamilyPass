using VanaCosmin.Family.Application.Authentication.Commands.ResendEmailConfirmation;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.ResendEmailConfirmation;

[TestClass]
public class ResendEmailConfirmationCommandValidatorTests
{
    private readonly ResendEmailConfirmationCommandValidator _validator = new();

    [TestMethod]
    public async Task Valid_email_passes() =>
        Assert.IsTrue((await _validator.ValidateAsync(new ResendEmailConfirmationCommand { Email = "ana@example.com" })).IsValid);

    [TestMethod]
    [DataRow("")]
    [DataRow("not-an-email")]
    public async Task Invalid_email_fails(string email) =>
        Assert.IsFalse((await _validator.ValidateAsync(new ResendEmailConfirmationCommand { Email = email })).IsValid);
}