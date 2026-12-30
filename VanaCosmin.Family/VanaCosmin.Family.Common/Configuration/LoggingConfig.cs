using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class LoggingConfig
{
    public const string SectionName = "LoggingConfig";
    public const string TableName = "Logs";

    public LoggingConfig()
    {
    }

    public LoggingConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public bool WriteToDatabase { get; set; } = true;
    public int RetentionDays { get; set; } = 30;

    public void Validate()
    {
        if (RetentionDays < 1)
            throw new InvalidOperationException($"{SectionName}:RetentionDays must be at least 1.");
    }
}