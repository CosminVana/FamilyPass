using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class PasswordHashingConfig
{
    public const string SectionName = "PasswordHashingConfig";
    public const int MinimumMemoryKiB = 19 * 1024;
    public const int MinimumIterations = 2;

    public PasswordHashingConfig()
    {
    }

    public PasswordHashingConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public int MemoryKiB { get; set; } = 64 * 1024;
    public int Iterations { get; set; } = 3;
    public int Parallelism { get; set; } = 1;

    public int MaxConcurrentHashes { get; set; } = 4;

    public int QueueLimit { get; set; } = 20;

    public long PeakMemoryBytes => (long)MemoryKiB * 1024 * MaxConcurrentHashes;

    public void Validate()
    {
        if (MemoryKiB < MinimumMemoryKiB)
            throw new InvalidOperationException($"{SectionName}:MemoryKiB must be at least {MinimumMemoryKiB} (19 MiB).");

        if (Iterations < MinimumIterations)
            throw new InvalidOperationException($"{SectionName}:Iterations must be at least {MinimumIterations}.");

        if (Parallelism < 1)
            throw new InvalidOperationException($"{SectionName}:Parallelism must be at least 1.");

        if (MaxConcurrentHashes < 1)
            throw new InvalidOperationException($"{SectionName}:MaxConcurrentHashes must be at least 1.");

        if (QueueLimit < 0)
            throw new InvalidOperationException($"{SectionName}:QueueLimit can't be negative.");
    }

    public void ValidateAgainstMemory(long availableBytes)
    {
        if (availableBytes > 0 && PeakMemoryBytes > availableBytes / 2)
            throw new InvalidOperationException(
                $"{SectionName}: {MaxConcurrentHashes} concurrent hashes of {MemoryKiB} KiB need {PeakMemoryBytes / (1024 * 1024)} MiB, "
                + $"more than half of the {availableBytes / (1024 * 1024)} MiB available. Lower MaxConcurrentHashes or give the server more memory.");
    }
}