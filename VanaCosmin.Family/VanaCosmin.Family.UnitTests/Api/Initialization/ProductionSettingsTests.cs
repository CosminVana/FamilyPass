using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using NSubstitute;
using VanaCosmin.Family.Api.Initialization;

namespace VanaCosmin.Family.UnitTests.Api.Initialization;

[TestClass]
public class ProductionSettingsTests
{
    private static readonly Dictionary<string, string?> Safe = new()
    {
        ["ConnectionStrings:ApplicationDbContext"] = "Server=sql.example.com;Database=FamilyVault;User ID=familyvault_app;Password=x;Encrypt=True",
        ["CorsConfig:AllowedOrigins:0"] = "https://app.example.com",
        ["FrontendConfig:BaseUrl"] = "https://app.example.com",
        ["AllowedHosts"] = "api.example.com",
        ["DatabaseConfig:EnableSensitiveDataLogging"] = "false",
    };

    private static IConfiguration Config(params (string Key, string? Value)[] overrides)
    {
        var values = new Dictionary<string, string?>(Safe);
        foreach (var (key, value) in overrides)
            values[key] = value;
        return new ConfigurationBuilder().AddInMemoryCollection(values).Build();
    }

    private static IHostEnvironment Environment(string name)
    {
        var environment = Substitute.For<IHostEnvironment>();
        environment.EnvironmentName.Returns(name);
        return environment;
    }

    [TestMethod]
    public void A_production_configuration_passes() =>
        ProductionSettings.Validate(Environment("Production"), Config());

    [TestMethod]
    public void Swagger_is_served_only_in_development()
    {
        Assert.IsTrue(ProductionSettings.SwaggerEnabled(Environment("Development")));
        Assert.IsFalse(ProductionSettings.SwaggerEnabled(Environment("Production")));
        Assert.IsFalse(ProductionSettings.SwaggerEnabled(Environment("Staging")));
        Assert.IsFalse(ProductionSettings.SwaggerEnabled(Environment("Testing")));
    }

    [TestMethod]
    public void Sensitive_data_logging_is_only_honoured_in_development()
    {
        var on = Config(("DatabaseConfig:EnableSensitiveDataLogging", "true"));

        Assert.IsTrue(ProductionSettings.SensitiveDataLoggingEnabled(Environment("Development"), on));
        Assert.IsFalse(ProductionSettings.SensitiveDataLoggingEnabled(Environment("Development"), Config()));
        Assert.IsFalse(ProductionSettings.SensitiveDataLoggingEnabled(Environment("Production"), on));
    }

    [TestMethod]
    public void Sensitive_data_logging_switched_on_fails_startup_outside_development()
    {
        var exception = Assert.ThrowsExactly<InvalidOperationException>(() =>
            ProductionSettings.Validate(Environment("Production"), Config(("DatabaseConfig:EnableSensitiveDataLogging", "true"))));

        StringAssert.Contains(exception.Message, "EnableSensitiveDataLogging");
    }

    [TestMethod]
    [DataRow("http://app.example.com")]
    [DataRow(null)]
    public void Cors_must_be_an_exact_https_origin(string? origin)
    {
        var problems = ProductionSettings.Problems(Config(("CorsConfig:AllowedOrigins:0", origin)));

        Assert.IsTrue(problems.Any(p => p.StartsWith("CorsConfig:AllowedOrigins", StringComparison.Ordinal)), string.Join("; ", problems));
    }

    [TestMethod]
    [DataRow("*")]
    [DataRow("api.example.com;*")]
    [DataRow("")]
    public void Allowed_hosts_must_be_named(string hosts) =>
        Assert.IsTrue(ProductionSettings.Problems(Config(("AllowedHosts", hosts))).Any(p => p.StartsWith("AllowedHosts", StringComparison.Ordinal)));

    [TestMethod]
    public void Frontend_must_use_https() =>
        Assert.IsTrue(ProductionSettings.Problems(Config(("FrontendConfig:BaseUrl", "http://app.example.com"))).Any(p => p.StartsWith("FrontendConfig", StringComparison.Ordinal)));

    [TestMethod]
    [DataRow("Server=sql;Database=FamilyVault;User ID=sa;Password=x", "'sa'")]
    [DataRow("Server=sql;Database=FamilyVault;User ID=app;Password=x;TrustServerCertificate=True", "TrustServerCertificate")]
    [DataRow("Server=sql;Database=FamilyVault;User ID=app;Password=x;Encrypt=False", "Encrypt=False")]
    [DataRow("", "missing")]
    public void The_connection_string_must_be_least_privilege_and_encrypted(string connectionString, string expected)
    {
        var problems = ProductionSettings.Problems(Config(("ConnectionStrings:ApplicationDbContext", connectionString)));

        Assert.HasCount(1, problems);
        StringAssert.Contains(problems[0], expected);
    }

    [TestMethod]
    public void Every_problem_is_named_at_once()
    {
        var exception = Assert.ThrowsExactly<InvalidOperationException>(() => ProductionSettings.Validate(
            Environment("Staging"),
            Config(("AllowedHosts", "*"), ("FrontendConfig:BaseUrl", null), ("DatabaseConfig:EnableSensitiveDataLogging", "true"))));

        StringAssert.Contains(exception.Message, "AllowedHosts");
        StringAssert.Contains(exception.Message, "FrontendConfig:BaseUrl");
        StringAssert.Contains(exception.Message, "EnableSensitiveDataLogging");
    }

    [TestMethod]
    [DataRow("Development")]
    [DataRow("Testing")]
    public void Local_environments_are_not_checked(string environment) =>
        ProductionSettings.Validate(Environment(environment), Config(("AllowedHosts", "*"), ("CorsConfig:AllowedOrigins:0", "http://localhost:5173")));
}