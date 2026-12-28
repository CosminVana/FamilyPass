using Microsoft.Data.SqlClient;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class ProductionSettings
{
    public const string TestingEnvironment = "Testing";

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

    public static IReadOnlyList<string> Problems(IConfiguration configuration)
    {
        List<string> problems = [];

        if (configuration.GetValue<bool>("DatabaseConfig:EnableSensitiveDataLogging"))
            problems.Add("DatabaseConfig:EnableSensitiveDataLogging must be false.");

        var origins = new CorsConfig(configuration).AllowedOrigins.Where(o => !string.IsNullOrWhiteSpace(o)).ToArray();
        if (origins.Length == 0)
            problems.Add($"{CorsConfig.SectionName}:AllowedOrigins must list the web app's exact origin.");
        foreach (var origin in origins.Where(o => !o.StartsWith("https://", StringComparison.OrdinalIgnoreCase)))
            problems.Add($"{CorsConfig.SectionName}:AllowedOrigins entry '{origin}' must use https.");

        var frontendUrl = configuration[$"{FrontendConfig.SectionName}:BaseUrl"];
        if (string.IsNullOrWhiteSpace(frontendUrl) || !frontendUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            problems.Add($"{FrontendConfig.SectionName}:BaseUrl must be the web app's https origin.");

        var allowedHosts = configuration["AllowedHosts"];
        if (string.IsNullOrWhiteSpace(allowedHosts) || allowedHosts.Split(';').Any(h => h.Trim() == "*"))
            problems.Add("AllowedHosts must name the API's host name(s), not '*'.");

        problems.AddRange(ConnectionStringProblems(configuration.GetConnectionString("ApplicationDbContext")));
        return problems;
    }

    private static IEnumerable<string> ConnectionStringProblems(string? connectionString)
    {
        const string name = "ConnectionStrings:ApplicationDbContext";
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            yield return $"{name} is missing.";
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
            yield return $"{name} must use the least-privilege application login, not 'sa'.";
        if (builder.TrustServerCertificate)
            yield return $"{name} must not set TrustServerCertificate=True: install a certificate the API trusts.";
        if (builder.Encrypt == SqlConnectionEncryptOption.Optional)
            yield return $"{name} must not set Encrypt=False.";
    }
}