using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class RateLimitConfig
{
    public const string SectionName = "RateLimitConfig";

    public RateLimitConfig()
    {
    }

    public RateLimitConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public int AuthPerIpPerMinute { get; set; } = 10;

    public int AuthPerEmailPerMinute { get; set; } = 5;

    public int LookupPerUserPerMinute { get; set; } = 10;

    public int DefaultPerUserPerMinute { get; set; } = 300;

    public int ConfirmationResendSeconds { get; set; } = 60;

    public void Validate()
    {
        if (AuthPerIpPerMinute < 1 || AuthPerEmailPerMinute < 1 || LookupPerUserPerMinute < 1 || DefaultPerUserPerMinute < 1)
            throw new InvalidOperationException($"{SectionName}: every limit must be at least 1.");

        if (ConfirmationResendSeconds < 1)
            throw new InvalidOperationException($"{SectionName}:ConfirmationResendSeconds must be at least 1.");
    }
}