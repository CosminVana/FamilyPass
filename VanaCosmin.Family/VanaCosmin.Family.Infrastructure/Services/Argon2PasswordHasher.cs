using Konscious.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services;

public class Argon2PasswordHasher<TUser>(PasswordHashingConfig config) : IPasswordHasher<TUser> where TUser : class
{
    private const string Prefix = "$argon2id$";
    private const int Version = 19;
    private const int SaltLength = 16;
    private const int HashLength = 32;
    private const int MaximumMemoryKiB = 4 * 1024 * 1024;

    private static readonly PasswordHasher<TUser> LegacyHasher = new();

    private readonly SemaphoreSlim _gate = new(Math.Max(1, config.MaxConcurrentHashes));

    public string HashPassword(TUser user, string password)
    {
        ArgumentNullException.ThrowIfNull(password);
        config.Validate();

        var salt = RandomNumberGenerator.GetBytes(SaltLength);
        var hash = ComputeGated(password, salt, config.MemoryKiB, config.Iterations, config.Parallelism, HashLength);

        return string.Create(CultureInfo.InvariantCulture,
            $"{Prefix}v={Version}$m={config.MemoryKiB},t={config.Iterations},p={config.Parallelism}${Encode(salt)}${Encode(hash)}");
    }

    public PasswordVerificationResult VerifyHashedPassword(TUser user, string hashedPassword, string providedPassword)
    {
        ArgumentNullException.ThrowIfNull(hashedPassword);
        ArgumentNullException.ThrowIfNull(providedPassword);

        if (!hashedPassword.StartsWith(Prefix, StringComparison.Ordinal))
            return VerifyLegacy(user, hashedPassword, providedPassword);

        if (!TryParse(hashedPassword, out var parameters))
            return PasswordVerificationResult.Failed;

        var computed = ComputeGated(providedPassword, parameters.Salt, parameters.MemoryKiB, parameters.Iterations,
            parameters.Parallelism, parameters.Hash.Length);

        if (!CryptographicOperations.FixedTimeEquals(computed, parameters.Hash))
            return PasswordVerificationResult.Failed;

        var belowCurrentCost = parameters.MemoryKiB < config.MemoryKiB
            || parameters.Iterations < config.Iterations
            || parameters.Parallelism != config.Parallelism;

        return belowCurrentCost ? PasswordVerificationResult.SuccessRehashNeeded : PasswordVerificationResult.Success;
    }

    private static PasswordVerificationResult VerifyLegacy(TUser user, string hashedPassword, string providedPassword)
    {
        try
        {
            return LegacyHasher.VerifyHashedPassword(user, hashedPassword, providedPassword) == PasswordVerificationResult.Failed
                ? PasswordVerificationResult.Failed
                : PasswordVerificationResult.SuccessRehashNeeded;
        }
        catch (FormatException)
        {
            return PasswordVerificationResult.Failed;
        }
    }

    private byte[] ComputeGated(string password, byte[] salt, int memoryKiB, int iterations, int parallelism, int length)
    {
        _gate.Wait();
        try
        {
            return Compute(password, salt, memoryKiB, iterations, parallelism, length);
        }
        finally
        {
            _gate.Release();
        }
    }

    private static byte[] Compute(string password, byte[] salt, int memoryKiB, int iterations, int parallelism, int length)
    {
        using var argon2 = new Argon2id(Encoding.UTF8.GetBytes(password))
        {
            Salt = salt,
            MemorySize = memoryKiB,
            Iterations = iterations,
            DegreeOfParallelism = parallelism,
        };

        return argon2.GetBytes(length);
    }

    private static bool TryParse(string encoded, out HashParameters parameters)
    {
        parameters = default;

        var parts = encoded.Split('$');
        if (parts.Length != 6 || parts[2] != $"v={Version}")
            return false;

        int memory = 0, iterations = 0, parallelism = 0;
        foreach (var setting in parts[3].Split(','))
        {
            var pair = setting.Split('=');
            if (pair.Length != 2 || !int.TryParse(pair[1], NumberStyles.None, CultureInfo.InvariantCulture, out var value))
                return false;

            switch (pair[0])
            {
                case "m": memory = value; break;
                case "t": iterations = value; break;
                case "p": parallelism = value; break;
                default: return false;
            }
        }

        if (memory is < 8 or > MaximumMemoryKiB || iterations < 1 || parallelism < 1)
            return false;

        if (!TryDecode(parts[4], out var salt) || !TryDecode(parts[5], out var hash) || salt.Length < 8 || hash.Length < 16)
            return false;

        parameters = new HashParameters(memory, iterations, parallelism, salt, hash);
        return true;
    }

    private static string Encode(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=');

    private static bool TryDecode(string value, out byte[] bytes)
    {
        var padded = value.PadRight(value.Length + ((4 - (value.Length % 4)) % 4), '=');
        bytes = new byte[padded.Length];
        if (!Convert.TryFromBase64String(padded, bytes, out var written))
            return false;

        bytes = bytes[..written];
        return true;
    }

    private readonly record struct HashParameters(int MemoryKiB, int Iterations, int Parallelism, byte[] Salt, byte[] Hash);
}