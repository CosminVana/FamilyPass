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

    public long LargeRequestBytes { get; set; } = 1024 * 1024;

    public int MaxConcurrentLargeRequests { get; set; } = 2;

    public int LargeRequestQueueLimit { get; set; } = 10;

    public int LargeRequestSeconds { get; set; } = 300;

    public void Validate()
    {
        if (MaxRequestBodyBytes < 1024)
            throw new InvalidOperationException($"{SectionName}:MaxRequestBodyBytes must be at least 1024.");

        if (LargeRequestBytes < MaxRequestBodyBytes)
            throw new InvalidOperationException($"{SectionName}:LargeRequestBytes can't be below MaxRequestBodyBytes.");

        if (MaxConcurrentLargeRequests < 1)
            throw new InvalidOperationException($"{SectionName}:MaxConcurrentLargeRequests must be at least 1.");

        if (LargeRequestQueueLimit < 0)
            throw new InvalidOperationException($"{SectionName}:LargeRequestQueueLimit can't be negative.");

        if (LargeRequestSeconds < 1)
            throw new InvalidOperationException($"{SectionName}:LargeRequestSeconds must be at least 1.");
    }
}