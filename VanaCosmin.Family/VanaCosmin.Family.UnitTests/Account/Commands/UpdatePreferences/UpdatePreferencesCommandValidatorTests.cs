using VanaCosmin.Family.Application.Account.Commands.UpdatePreferences;
using VanaCosmin.Family.Application.Account.Dto;

namespace VanaCosmin.Family.UnitTests.Account.Commands.UpdatePreferences;

[TestClass]
public sealed class UpdatePreferencesCommandValidatorTests
{
    private readonly UpdatePreferencesCommandValidator _validator = new();

    private static UpdatePreferencesCommand Command(int autoLockMinutes = 15, int clipboardClearSeconds = 30) => new()
    {
        Preferences = new UserPreferencesDto { AutoLockMinutes = autoLockMinutes, ClipboardClearSeconds = clipboardClearSeconds },
    };

    [TestMethod]
    [DataRow(1, 5)]
    [DataRow(15, 30)]
    [DataRow(240, 300)]
    public async Task Values_inside_the_ranges_pass(int autoLockMinutes, int clipboardClearSeconds)
    {
        var result = await _validator.ValidateAsync(Command(autoLockMinutes, clipboardClearSeconds));

        Assert.IsTrue(result.IsValid);
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(-1)]
    [DataRow(241)]
    public async Task Auto_lock_outside_1_to_240_minutes_fails(int autoLockMinutes)
    {
        var result = await _validator.ValidateAsync(Command(autoLockMinutes: autoLockMinutes));

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "Preferences.AutoLockMinutes"));
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(4)]
    [DataRow(301)]
    public async Task Clipboard_clearing_outside_5_to_300_seconds_fails(int clipboardClearSeconds)
    {
        var result = await _validator.ValidateAsync(Command(clipboardClearSeconds: clipboardClearSeconds));

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "Preferences.ClipboardClearSeconds"));
    }

    [TestMethod]
    public async Task A_missing_body_fails()
    {
        var result = await _validator.ValidateAsync(new UpdatePreferencesCommand { Preferences = null! });

        Assert.IsFalse(result.IsValid);
    }
}