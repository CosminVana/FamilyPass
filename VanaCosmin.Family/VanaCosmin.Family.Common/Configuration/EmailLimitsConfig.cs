using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class EmailLimitsConfig
{
    public const string SectionName = "EmailLimitsConfig";

    public EmailLimitsConfig()
    {
    }

    public EmailLimitsConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public int EmailChangesPerUserPerHour { get; set; } = 5;

    public int InvitationsPerUserPerHour { get; set; } = 30;

    public int NotificationsPerUserPerHour { get; set; } = 60;

    public int DailyLimit { get; set; } = 200;

    public string AlertAddress { get; set; } = string.Empty;

    public void Validate()
    {
        if (EmailChangesPerUserPerHour < 1 || InvitationsPerUserPerHour < 1 || NotificationsPerUserPerHour < 1 || DailyLimit < 1)
            throw new InvalidOperationException($"{SectionName}: every limit must be at least 1.");
    }
}