namespace VanaCosmin.Family.Common.Crypto;

public static class KdfPolicy
{
    public const int SaltLength = 16;

    public const int MinimumMemoryKiB = 19 * 1024;

    public const int MaximumMemoryKiB = 512 * 1024;

    public const int MinimumIterations = 2;
    public const int MaximumIterations = 10;

    public static bool IsValidMemoryKiB(int memoryKiB) =>
        memoryKiB is >= MinimumMemoryKiB and <= MaximumMemoryKiB && memoryKiB % 1024 == 0;

    public static bool IsValidIterations(int iterations) =>
        iterations is >= MinimumIterations and <= MaximumIterations;
}