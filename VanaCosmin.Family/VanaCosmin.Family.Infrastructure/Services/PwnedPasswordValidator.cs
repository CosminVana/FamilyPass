using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Logging;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services;

public static class BreachedPasswordCheck
{
    public const string HttpClientName = "HaveIBeenPwned";

    public const string ErrorCode = "PasswordBreached";
}

public class PwnedPasswordValidator<TUser>(
    IHttpClientFactory httpClientFactory,
    BreachedPasswordConfig config,
    ILogger<PwnedPasswordValidator<TUser>> logger) : IPasswordValidator<TUser> where TUser : class
{
    public async Task<IdentityResult> ValidateAsync(UserManager<TUser> manager, TUser user, string? password)
    {
        if (!config.Enabled || string.IsNullOrEmpty(password))
            return IdentityResult.Success;

        var sha1 = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(password)));
        var prefix = sha1[..5];
        var suffix = sha1[5..];

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(config.TimeoutSeconds));
            using var client = httpClientFactory.CreateClient(BreachedPasswordCheck.HttpClientName);
            using var request = new HttpRequestMessage(HttpMethod.Get, $"range/{prefix}");
            request.Headers.Add("Add-Padding", "true");

            using var response = await client.SendAsync(request, timeout.Token);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadAsStringAsync(timeout.Token);

            return IsBreached(body, suffix)
                ? IdentityResult.Failed(new IdentityError
                {
                    Code = BreachedPasswordCheck.ErrorCode,
                    Description = "This password has appeared in a data breach. Choose a different one.",
                })
                : IdentityResult.Success;
        }
        catch (Exception exception) when (exception is HttpRequestException or OperationCanceledException)
        {
            logger.LogWarning("Breached-password check unavailable ({Reason}); accepting the password.", exception.GetType().Name);
            return IdentityResult.Success;
        }
    }

    private static bool IsBreached(string body, string suffix)
    {
        foreach (var line in body.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var separator = line.IndexOf(':');
            if (separator <= 0 || !line.AsSpan(0, separator).Equals(suffix, StringComparison.OrdinalIgnoreCase))
                continue;

            return long.TryParse(line.AsSpan(separator + 1), out var count) && count > 0;
        }

        return false;
    }
}