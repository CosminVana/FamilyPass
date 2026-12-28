namespace VanaCosmin.Family.Application.Authentication.Services;

public static class DeviceFingerprint
{
    public const string Unknown = "Unknown device";

    public static string Family(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent))
            return Unknown;

        return $"{Browser(userAgent)} on {OperatingSystem(userAgent)}";
    }

    public static string? BrowserOf(string? userAgent) =>
        string.IsNullOrWhiteSpace(userAgent) ? null : Browser(userAgent);

    public static string? OperatingSystemOf(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent))
            return null;

        var system = OperatingSystem(userAgent);
        return system == UnknownSystem ? null : system;
    }

    private const string UnknownSystem = "an unknown system";

    public static string Label(string? deviceName, string? userAgent) =>
        string.IsNullOrWhiteSpace(deviceName) ? Family(userAgent) : deviceName.Trim();

    private static string Browser(string ua) => ua switch
    {
        _ when Has(ua, "Edg/") || Has(ua, "EdgA/") || Has(ua, "EdgiOS/") => "Edge",
        _ when Has(ua, "OPR/") || Has(ua, "Opera") => "Opera",
        _ when Has(ua, "Firefox/") || Has(ua, "FxiOS/") => "Firefox",
        _ when Has(ua, "Chrome/") || Has(ua, "CriOS/") => "Chrome",
        _ when Has(ua, "Safari/") => "Safari",
        _ => "Browser",
    };

    private static string OperatingSystem(string ua) => ua switch
    {
        _ when Has(ua, "Windows") => "Windows",
        _ when Has(ua, "Android") => "Android",
        _ when Has(ua, "iPhone") || Has(ua, "iPad") || Has(ua, "iPod") => "iOS",
        _ when Has(ua, "Mac OS X") || Has(ua, "Macintosh") => "macOS",
        _ when Has(ua, "CrOS") => "ChromeOS",
        _ when Has(ua, "Linux") || Has(ua, "X11") => "Linux",
        _ => UnknownSystem,
    };

    private static bool Has(string value, string part) => value.Contains(part, StringComparison.OrdinalIgnoreCase);
}