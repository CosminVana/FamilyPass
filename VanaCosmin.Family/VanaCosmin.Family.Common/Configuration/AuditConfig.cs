using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class AuditConfig
{
    public const string SectionName = "AuditConfig";

    public AuditConfig()
    {
    }

    public AuditConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public int RetentionMonths { get; set; } = 12;

    public void Validate()
    {
        if (RetentionMonths < 1)
            throw new InvalidOperationException($"{SectionName}:RetentionMonths must be at least 1.");
    }
}