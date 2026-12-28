using VanaCosmin.Family.Application.Authentication.Commands.ChangePassword;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.ChangePassword;

[TestClass]
public class ChangePasswordCommandValidatorTests
{
    private readonly ChangePasswordCommandValidator _validator = new();

    private static ChangePasswordCommand Command(string current = "the current password", string next = "a brand new password") =>
        new() { CurrentPassword = current, NewPassword = next };

    [TestMethod]
    public async Task Valid_command_passes() => Assert.IsTrue((await _validator.ValidateAsync(Command())).IsValid);

    [TestMethod]
    public async Task Missing_current_password_fails()
    {
        var result = await _validator.ValidateAsync(Command(current: ""));

        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(ChangePasswordCommand.CurrentPassword)));
    }

    [TestMethod]
    public async Task A_short_new_password_fails()
    {
        var result = await _validator.ValidateAsync(Command(next: "too short"));

        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(ChangePasswordCommand.NewPassword)));
    }

    [TestMethod]
    public async Task The_new_password_must_differ_from_the_current_one()
    {
        var result = await _validator.ValidateAsync(Command(current: "same password here", next: "same password here"));

        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(ChangePasswordCommand.NewPassword)));
    }
}