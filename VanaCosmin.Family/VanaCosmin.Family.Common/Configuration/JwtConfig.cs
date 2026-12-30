using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class JwtConfig
{
    public const string SectionName = "JwtConfig";
    public const int MinimumSecretBytes = 32;
    public const int MinimumAccessTokenMinutes = 5;
    public const int MaximumAccessTokenMinutes = 15;

    public JwtConfig()
    {
    }

    public JwtConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public string Secret { get; set; } = string.Empty;
    public string Issuer { get; set; } = string.Empty;
    public string Audience { get; set; } = string.Empty;

    public int ExpiresIn { get; set; } = 10;

    public int RefreshTokenLifetimeDays { get; set; } = 14;

    public int MaximumSessionDays { get; set; } = 90;

    public string RefreshCookiePath { get; set; } = "/auth";

    public int ConcurrentRefreshGraceSeconds { get; set; } = 10;

    public int StepUpMinutes { get; set; } = 5;

    public void Validate()
    {
        if (string.IsNullOrWhiteSpace(Secret))
            throw new InvalidOperationException(
                $"{SectionName}:{nameof(Secret)} is missing. Set it with `dotnet user-secrets set \"{SectionName}:{nameof(Secret)}\" \"<value>\"` " +
                $"in VanaCosmin.Family.Api (local) or the {SectionName}__{nameof(Secret)} environment variable (deployed). See README.md.");

        if (System.Text.Encoding.UTF8.GetByteCount(Secret) < MinimumSecretBytes)
            throw new InvalidOperationException($"{SectionName}:{nameof(Secret)} must be at least {MinimumSecretBytes} bytes.");

        if (string.IsNullOrWhiteSpace(Issuer) || string.IsNullOrWhiteSpace(Audience))
            throw new InvalidOperationException($"{SectionName}:Issuer and {SectionName}:Audience are required.");

        if (ExpiresIn is < MinimumAccessTokenMinutes or > MaximumAccessTokenMinutes)
            throw new InvalidOperationException(
                $"{SectionName}:ExpiresIn must be between {MinimumAccessTokenMinutes} and {MaximumAccessTokenMinutes} minutes.");

        if (RefreshTokenLifetimeDays < 1)
            throw new InvalidOperationException($"{SectionName}:RefreshTokenLifetimeDays must be at least 1.");

        if (MaximumSessionDays < RefreshTokenLifetimeDays)
            throw new InvalidOperationException(
                $"{SectionName}:{nameof(MaximumSessionDays)} must be at least {nameof(RefreshTokenLifetimeDays)}.");

        if (StepUpMinutes is < 1 or > MaximumAccessTokenMinutes)
            throw new InvalidOperationException($"{SectionName}:{nameof(StepUpMinutes)} must be between 1 and {MaximumAccessTokenMinutes} minutes.");

        if (!RefreshCookiePath.StartsWith('/'))
            throw new InvalidOperationException($"{SectionName}:RefreshCookiePath must start with '/'.");

        if (ConcurrentRefreshGraceSeconds is < 0 or > 60)
            throw new InvalidOperationException($"{SectionName}:ConcurrentRefreshGraceSeconds must be between 0 and 60.");
    }
}