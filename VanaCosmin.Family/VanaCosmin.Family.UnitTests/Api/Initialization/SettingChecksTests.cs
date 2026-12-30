using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using NSubstitute;
using System.Net;
using VanaCosmin.Family.Api.Initialization;

namespace VanaCosmin.Family.UnitTests.Api.Initialization;

[TestClass]
public class SettingChecksTests
{
    private static readonly IPAddress Visitor = IPAddress.Parse("203.0.113.7");

    private static readonly Dictionary<string, string?> Safe = new()
    {
        ["ConnectionStrings:ApplicationDbContext"] = "Server=sql.example.com;Database=FamilyVault;User ID=familyvault_app;Password=x;Encrypt=True",
        ["CorsConfig:AllowedOrigins:0"] = "https://app.example.com",
        ["FrontendConfig:BaseUrl"] = "https://app.example.com",
        ["AllowedHosts"] = "api.example.com",
        ["EmailConfig:DeliveryMethod"] = "Smtp",
        ["EmailConfig:EnableSsl"] = "true",
    };

    private static SettingChecksResult Run(
        string environmentName = "Production", IPAddress? address = null, string? unusedForwardedFor = null, params (string Key, string? Value)[] overrides)
    {
        var values = new Dictionary<string, string?>(Safe);
        foreach (var (key, value) in overrides)
            values[key] = value;
        var environment = Substitute.For<IHostEnvironment>();
        environment.EnvironmentName.Returns(environmentName);
        return SettingChecks.Run(environment, new ConfigurationBuilder().AddInMemoryCollection(values).Build(), address ?? Visitor, unusedForwardedFor);
    }

    private static string[] Unsafe(SettingChecksResult result) => [.. result.Checks.Where(c => !c.Safe).Select(c => c.Setting)];

    [TestMethod]
    public void A_safe_configuration_passes_every_check()
    {
        var result = Run();

        Assert.IsTrue(result.Safe, string.Join("; ", result.Checks.SelectMany(c => c.Problems)));
        Assert.AreEqual("203.0.113.7", result.YourAddress);
    }

    [TestMethod]
    [DataRow("EmailConfig:EnableSsl", "false")]
    [DataRow("EmailConfig:DeliveryMethod", "PickupDirectory")]
    [DataRow("BreachedPasswordConfig:Enabled", "false")]
    [DataRow("RegistrationConfig:AutoConfirmEmail", "true")]
    [DataRow("DatabaseConfig:EnableSensitiveDataLogging", "true")]
    [DataRow("AllowedHosts", "*")]
    [DataRow("FrontendConfig:BaseUrl", "http://app.example.com")]
    public void An_unsafe_setting_is_named(string setting, string value)
    {
        var result = Run(overrides: (setting, value));

        Assert.IsFalse(result.Safe);
        CollectionAssert.AreEqual(new[] { setting }, Unsafe(result));
    }

    [TestMethod]
    [DataRow("Development")]
    [DataRow("Testing")]
    public void A_developer_environment_is_named(string environmentName) =>
        CollectionAssert.AreEqual(new[] { SettingChecks.EnvironmentSetting }, Unsafe(Run(environmentName)));

    [TestMethod]
    [DataRow("203.0.113.7", "198.51.100.9")]
    [DataRow("127.0.0.1", null)]
    [DataRow("::1", null)]
    [DataRow("10.1.2.3", null)]
    [DataRow("172.20.0.5", null)]
    [DataRow("192.168.1.20", null)]
    [DataRow("::ffff:192.168.1.20", null)]
    [DataRow("169.254.130.1", null)]
    [DataRow("100.64.0.9", null)]
    [DataRow("fd00::5", null)]
    [DataRow("fe80::5", null)]
    public void An_address_that_is_not_the_visitors_is_named(string address, string? unusedForwardedFor) =>
        CollectionAssert.AreEqual(
            new[] { SettingChecks.VisitorAddressSetting },
            Unsafe(Run(address: IPAddress.Parse(address), unusedForwardedFor: unusedForwardedFor)));

    [TestMethod]
    [DataRow("203.0.113.7")]
    [DataRow("172.32.0.1")]
    [DataRow("2001:db8::7")]
    public void A_public_address_is_the_visitors(string address) => Assert.IsTrue(Run(address: IPAddress.Parse(address)).Safe);

    [TestMethod]
    [DataRow("EmailConfig:EnableSsl", "false")]
    [DataRow("EmailConfig:DeliveryMethod", "PickupDirectory")]
    [DataRow("BreachedPasswordConfig:Enabled", "false")]
    public void The_checks_do_not_stop_the_api_from_starting(string setting, string value)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>(Safe) { [setting] = value }).Build();
        var environment = Substitute.For<IHostEnvironment>();
        environment.EnvironmentName.Returns("Production");

        ProductionSettings.Validate(environment, configuration);
    }
}