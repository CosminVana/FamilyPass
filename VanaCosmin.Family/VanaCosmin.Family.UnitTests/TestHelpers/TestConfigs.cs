using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class TestConfigs
{
    public static ServerKeyConfig ServerKey() => new() { Key = Convert.ToBase64String(new byte[ServerKeyConfig.KeyLength]) };

    public static JwtConfig Jwt() => new()
    {
        Issuer = "https://tests.local",
        Audience = "https://tests.local",
        Secret = "test-secret-test-secret-test-secret-0123456789",
        ExpiresIn = 10,
        RefreshTokenLifetimeDays = 14,
        MaximumSessionDays = 90,
        RefreshCookiePath = "/auth",
        ConcurrentRefreshGraceSeconds = 10,
        StepUpMinutes = 5,
    };
}