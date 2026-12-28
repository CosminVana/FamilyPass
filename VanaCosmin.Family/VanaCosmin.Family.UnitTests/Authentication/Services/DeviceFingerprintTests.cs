using VanaCosmin.Family.Application.Authentication.Services;

namespace VanaCosmin.Family.UnitTests.Authentication.Services;

[TestClass]
public sealed class DeviceFingerprintTests
{
    [TestMethod]
    [DataRow("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0", "Firefox on Windows")]
    [DataRow("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36", "Chrome on Windows")]
    [DataRow("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0", "Edge on Windows")]
    [DataRow("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15", "Safari on macOS")]
    [DataRow("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", "Safari on iOS")]
    [DataRow("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36", "Chrome on Android")]
    [DataRow("Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0", "Firefox on Linux")]
    public void Describes_the_browser_and_system_without_version_numbers(string userAgent, string expected) =>
        Assert.AreEqual(expected, DeviceFingerprint.Family(userAgent));

    [TestMethod]
    public void A_browser_update_keeps_the_same_family() =>
        Assert.AreEqual(
            DeviceFingerprint.Family("Mozilla/5.0 (Windows NT 10.0; rv:127.0) Gecko/20100101 Firefox/127.0"),
            DeviceFingerprint.Family("Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0"));

    [TestMethod]
    [DataRow(null)]
    [DataRow("")]
    [DataRow("   ")]
    public void A_missing_user_agent_is_unknown(string? userAgent) =>
        Assert.AreEqual(DeviceFingerprint.Unknown, DeviceFingerprint.Family(userAgent));

    [TestMethod]
    public void The_label_prefers_the_device_name()
    {
        Assert.AreEqual("Ana's laptop", DeviceFingerprint.Label("  Ana's laptop ", "Firefox/128.0 Windows"));
        Assert.AreEqual("Firefox on Windows", DeviceFingerprint.Label(null, "Mozilla/5.0 (Windows NT 10.0) Firefox/128.0"));
    }

    [TestMethod]
    public void Browser_and_system_are_available_separately_and_null_when_unknown()
    {
        const string android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

        Assert.AreEqual("Chrome", DeviceFingerprint.BrowserOf(android));
        Assert.AreEqual("Android", DeviceFingerprint.OperatingSystemOf(android));
        Assert.AreEqual("Browser", DeviceFingerprint.BrowserOf("curl/8.0"));
        Assert.IsNull(DeviceFingerprint.OperatingSystemOf("curl/8.0"));
        Assert.IsNull(DeviceFingerprint.BrowserOf(null));
        Assert.IsNull(DeviceFingerprint.OperatingSystemOf(" "));
    }
}