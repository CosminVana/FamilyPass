using System.Net;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Api.Initialization;

public sealed record SettingCheck(string Setting, IReadOnlyList<string> Problems)
{
    public bool Safe => Problems.Count == 0;
}

public sealed record SettingChecksResult(string? YourAddress, IReadOnlyList<SettingCheck> Checks)
{
    public bool Safe => Checks.All(c => c.Safe);
}

public static class SettingChecks
{
    public const string Path = "/setting-checks";
    public const string EnvironmentSetting = "ASPNETCORE_ENVIRONMENT";
    public const string VisitorAddressSetting = "ASPNETCORE_FORWARDEDHEADERS_ENABLED";

    private const string ForwardedForHeader = "X-Forwarded-For";

    private static readonly IPNetwork[] InternalNetworks =
    [
        IPNetwork.Parse("10.0.0.0/8"),
        IPNetwork.Parse("100.64.0.0/10"),
        IPNetwork.Parse("169.254.0.0/16"),
        IPNetwork.Parse("172.16.0.0/12"),
        IPNetwork.Parse("192.168.0.0/16"),
        IPNetwork.Parse("fc00::/7"),
        IPNetwork.Parse("fe80::/10"),
    ];

    public static void MapSettingChecks(this WebApplication app) =>
        app.MapGet(Path, (HttpContext context) => Run(
                app.Environment,
                app.Configuration,
                context.Connection.RemoteIpAddress,
                context.Request.Headers[ForwardedForHeader]))
            .RequireAuthorization(policy => policy.RequireRole(Roles.GlobalAdministrator));

    public static SettingChecksResult Run(
        IHostEnvironment environment, IConfiguration configuration, IPAddress? address, string? unusedForwardedFor)
    {
        var visitor = address is { IsIPv4MappedToIPv6: true } ? address.MapToIPv4() : address;
        var email = new EmailConfig(configuration);

        return new SettingChecksResult(visitor?.ToString(),
        [
            Check(EnvironmentSetting, ProductionSettings.IsLocal(environment),
                $"The API runs as {environment.EnvironmentName}, which skips the checks at start-up. Use Production."),
            .. ProductionSettings.Checks(configuration),
            Check($"{RegistrationConfig.SectionName}:{nameof(RegistrationConfig.AutoConfirmEmail)}",
                new RegistrationConfig(configuration).AutoConfirmEmail,
                "Must be false, or anyone can register with an email address that isn't theirs."),
            Check($"{BreachedPasswordConfig.SectionName}:{nameof(BreachedPasswordConfig.Enabled)}",
                !new BreachedPasswordConfig(configuration).Enabled,
                "Must be true, or login passwords from known leaks are accepted."),
            Check($"{EmailConfig.SectionName}:{nameof(EmailConfig.DeliveryMethod)}",
                email.DeliveryMethod != EmailDeliveryMethod.Smtp,
                "Must be Smtp, or emails are saved to a folder and nobody receives them."),
            Check($"{EmailConfig.SectionName}:{nameof(EmailConfig.EnableSsl)}",
                !email.EnableSsl,
                "Must be true, or emails and the mail login are sent without encryption."),
            Check(VisitorAddressSetting,
                !string.IsNullOrEmpty(unusedForwardedFor) || IsInternal(visitor),
                $"The API sees {visitor?.ToString() ?? "no address"} instead of the visitor's address. Sign-in limits, activity and new-device emails need the real one."),
        ]);
    }

    private static SettingCheck Check(string setting, bool isUnsafe, string problem) => new(setting, isUnsafe ? [problem] : []);

    private static bool IsInternal(IPAddress? address) =>
        address is null || IPAddress.IsLoopback(address) || InternalNetworks.Any(network => network.Contains(address));
}