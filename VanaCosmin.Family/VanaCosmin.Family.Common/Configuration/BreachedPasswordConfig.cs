using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class BreachedPasswordConfig
{
    public const string SectionName = "BreachedPasswordConfig";

    public BreachedPasswordConfig()
    {
    }

    public BreachedPasswordConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public bool Enabled { get; set; } = true;
    public string ApiBaseUrl { get; set; } = "https://api.pwnedpasswords.com/";
    public int TimeoutSeconds { get; set; } = 5;
}