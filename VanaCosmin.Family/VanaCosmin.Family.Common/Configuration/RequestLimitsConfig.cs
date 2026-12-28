using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class RequestLimitsConfig
{
    public const string SectionName = "RequestLimitsConfig";

    public RequestLimitsConfig()
    {
    }

    public RequestLimitsConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public long MaxRequestBodyBytes { get; set; } = 256 * 1024;

    public void Validate()
    {
        if (MaxRequestBodyBytes < 1024)
            throw new InvalidOperationException($"{SectionName}:MaxRequestBodyBytes must be at least 1024.");
    }
}