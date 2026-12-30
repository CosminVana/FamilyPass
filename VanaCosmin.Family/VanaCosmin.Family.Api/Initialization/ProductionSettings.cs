using Microsoft.Data.SqlClient;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class ProductionSettings
{
    public const string TestingEnvironment = "Testing";

    private const string ConnectionStringName = "ConnectionStrings:ApplicationDbContext";

    public static bool IsLocal(IHostEnvironment environment) =>
        environment.IsDevelopment() || environment.IsEnvironment(TestingEnvironment);

    public static bool SwaggerEnabled(IHostEnvironment environment) => environment.IsDevelopment();

    public static bool SensitiveDataLoggingEnabled(IHostEnvironment environment, IConfiguration configuration) =>
        environment.IsDevelopment() && configuration.GetValue<bool>("DatabaseConfig:EnableSensitiveDataLogging");

    public static void Validate(IHostEnvironment environment, IConfiguration configuration)
    {
        if (IsLocal(environment))
            return;

        var problems = Problems(configuration);
        if (problems.Count > 0)
            throw new InvalidOperationException(
                $"The {environment.EnvironmentName} configuration is not safe to run:{Environment.NewLine}- "
                + string.Join($"{Environment.NewLine}- ", problems));
    }

    public static IReadOnlyList<string> Problems(IConfiguration configuration) =>
        [.. Checks(configuration).SelectMany(c => c.Problems)];

    public static IReadOnlyList<SettingCheck> Checks(IConfiguration configuration) =>
    [
        new("DatabaseConfig:EnableSensitiveDataLogging", [.. SensitiveDataLoggingProblems(configuration)]),
        new($"{CorsConfig.SectionName}:AllowedOrigins", [.. OriginProblems(new CorsConfig(configuration).AllowedOrigins)]),
        new($"{FrontendConfig.SectionName}:BaseUrl", [.. FrontendProblems(configuration[$"{FrontendConfig.SectionName}:BaseUrl"])]),
        new("AllowedHosts", [.. AllowedHostsProblems(configuration["AllowedHosts"])]),
        new(ConnectionStringName, [.. ConnectionStringProblems(configuration.GetConnectionString("ApplicationDbContext"))]),
    ];

    private static IEnumerable<string> SensitiveDataLoggingProblems(IConfiguration configuration)
    {
        if (configuration.GetValue<bool>("DatabaseConfig:EnableSensitiveDataLogging"))
            yield return "DatabaseConfig:EnableSensitiveDataLogging must be false.";
    }

    private static IEnumerable<string> OriginProblems(IEnumerable<string> allowedOrigins)
    {
        var origins = allowedOrigins.Where(o => !string.IsNullOrWhiteSpace(o)).ToArray();
        if (origins.Length == 0)
            yield return $"{CorsConfig.SectionName}:AllowedOrigins must list the web app's exact origin.";
        foreach (var origin in origins.Where(o => !o.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
            yield return $"{CorsConfig.SectionName}:AllowedOrigins entry '{origin}' must use https.";
    }

    private static IEnumerable<string> FrontendProblems(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            yield return $"{FrontendConfig.SectionName}:BaseUrl must be the web app's https origin.";
    }

    private static IEnumerable<string> AllowedHostsProblems(string? hosts)
    {
        if (string.IsNullOrWhiteSpace(hosts) || hosts.Split(';').Any(h => h.Trim() == "*"))
            yield return "AllowedHosts must name the API's host name(s), not '*'.";
    }

    private static IEnumerable<string> ConnectionStringProblems(string? connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            yield return $"{ConnectionStringName} is missing.";
            yield break;
        }

        SqlConnectionStringBuilder builder;
        try
        {
            builder = new SqlConnectionStringBuilder(connectionString);
        }
        catch (ArgumentException)
        {
            yield break;
        }

        if (string.Equals(builder.UserID, "sa", StringComparison.OrdinalIgnoreCase))
            yield return $"{ConnectionStringName} must use the least-privilege application login, not 'sa'.";
        if (builder.TrustServerCertificate)
            yield return $"{ConnectionStringName} must not set TrustServerCertificate=True: install a certificate the API trusts.";
        if (builder.Encrypt == SqlConnectionEncryptOption.Optional)
            yield return $"{ConnectionStringName} must not set Encrypt=False.";
    }
}