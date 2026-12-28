using VanaCosmin.Family.Application.Account.Commands.ReportActivity;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.UnitTests.Account.Commands.ReportActivity;

[TestClass]
public sealed class ReportActivityCommandValidatorTests
{
    private readonly ReportActivityCommandValidator _validator = new();

    [TestMethod]
    public async Task A_fingerprint_mismatch_about_a_user_passes()
    {
        var result = await _validator.ValidateAsync(new ReportActivityCommand { Action = "fingerprintMismatch", TargetUserId = Guid.NewGuid() });

        Assert.IsTrue(result.IsValid);
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("FingerprintMismatch")]
    [DataRow("signedIn")]
    [DataRow("itemPurged")]
    [DataRow("Export")]
    public async Task Actions_outside_the_allow_list_fail(string action)
    {
        var result = await _validator.ValidateAsync(new ReportActivityCommand { Action = action, TargetUserId = Guid.NewGuid() });

        Assert.IsFalse(result.IsValid);
        Assert.IsTrue(result.Errors.Any(e => e.PropertyName == nameof(ReportActivityCommand.Action)));
    }

    [TestMethod]
    public async Task A_fingerprint_mismatch_needs_the_user_it_is_about()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new ReportActivityCommand { Action = "fingerprintMismatch" })).IsValid);
        Assert.IsFalse((await _validator.ValidateAsync(new ReportActivityCommand { Action = "fingerprintMismatch", TargetUserId = Guid.Empty })).IsValid);
    }

    [TestMethod]
    [DataRow("encryptedJson")]
    [DataRow("json")]
    [DataRow("csv")]
    public async Task An_export_with_its_format_and_counts_passes(string format)
    {
        var result = await _validator.ValidateAsync(new ReportActivityCommand { Action = "export", Format = format, Count = 12, VaultCount = 2 });

        Assert.IsTrue(result.IsValid);
    }

    [TestMethod]
    public async Task An_export_needs_a_known_format_counts_and_no_target()
    {
        ReportActivityCommand Valid() => new() { Action = "export", Format = "csv", Count = 3, VaultCount = 1 };
        ReportActivityCommand[] invalid =
        [
            new() { Action = "export", Format = "xml", Count = 3, VaultCount = 1 },
            new() { Action = "export", Count = 3, VaultCount = 1 },
            new() { Action = "export", Format = "csv", VaultCount = 1 },
            new() { Action = "export", Format = "csv", Count = -1, VaultCount = 1 },
            new() { Action = "export", Format = "csv", Count = 3, VaultCount = 0 },
            new() { Action = "export", Format = "csv", Count = 3 },
        ];
        var withTarget = Valid();
        withTarget.TargetUserId = Guid.NewGuid();

        foreach (var command in invalid.Append(withTarget))
            Assert.IsFalse((await _validator.ValidateAsync(command)).IsValid, $"{command.Format}/{command.Count}/{command.VaultCount}");
    }

    [TestMethod]
    public void The_allow_list_is_pinned()
    {
        CollectionAssert.AreEquivalent(
            new Dictionary<string, AuditAction>
            {
                ["fingerprintMismatch"] = AuditAction.FingerprintMismatch,
                ["export"] = AuditAction.ItemsExported,
            },
            ReportActivityCommand.AllowedActions.ToDictionary());
    }
}