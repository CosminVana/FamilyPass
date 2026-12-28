using VanaCosmin.Family.Application.Authentication.Commands.ResetPassword;

namespace VanaCosmin.Family.UnitTests.Authentication.Commands.ResetPassword;

[TestClass]
public class ResetPasswordCommandValidatorTests
{
    private readonly ResetPasswordCommandValidator _validator = new();

    private static ResetPasswordCommand Command(Guid? userId = null, string token = "token", string password = "a brand new password") =>
        new() { UserId = userId ?? Guid.NewGuid(), Token = token, NewPassword = password };

    [TestMethod]
    public async Task Valid_command_passes() => Assert.IsTrue((await _validator.ValidateAsync(Command())).IsValid);

    [TestMethod]
    public async Task Missing_user_fails() =>
        Assert.IsTrue((await _validator.ValidateAsync(Command(userId: Guid.Empty))).Errors.Any(e => e.PropertyName == nameof(ResetPasswordCommand.UserId)));

    [TestMethod]
    public async Task Missing_token_fails() =>
        Assert.IsTrue((await _validator.ValidateAsync(Command(token: ""))).Errors.Any(e => e.PropertyName == nameof(ResetPasswordCommand.Token)));

    [TestMethod]
    public async Task A_short_password_fails() =>
        Assert.IsTrue((await _validator.ValidateAsync(Command(password: "too short"))).Errors.Any(e => e.PropertyName == nameof(ResetPasswordCommand.NewPassword)));
}