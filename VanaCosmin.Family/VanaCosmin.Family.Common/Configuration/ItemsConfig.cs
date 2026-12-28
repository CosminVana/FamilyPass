using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class ItemsConfig
{
    public const string SectionName = "ItemsConfig";

    public ItemsConfig()
    {
    }

    public ItemsConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public int MaxRevisions { get; set; } = 10;

    public int TrashRetentionDays { get; set; } = 30;

    public void Validate()
    {
        if (MaxRevisions < 1)
            throw new InvalidOperationException($"{SectionName}:MaxRevisions must be at least 1.");
        if (TrashRetentionDays < 1)
            throw new InvalidOperationException($"{SectionName}:TrashRetentionDays must be at least 1.");
    }
}