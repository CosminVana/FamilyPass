using System.Reflection;
using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.UnitTests.Shared.Email;

[TestClass]
public class EmailTemplatesTests
{
    private const string Hostile = "<b>Ana & \"co\"</b>";
    private static readonly Uri OneTimeLink = new("https://app.test/confirm-email?token=ONE-TIME-LINK-TOKEN");
    private static readonly DateTime When = new(2026, 3, 9, 14, 5, 0, DateTimeKind.Utc);

    private static readonly string[] ForbiddenParameterWords = ["token", "secret", "password", "key", "hash", "code"];

    public static IEnumerable<object[]> Templates() =>
        typeof(EmailTemplates).GetMethods(BindingFlags.Public | BindingFlags.Static)
            .Where(m => m.ReturnType == typeof(EmailMessage))
            .Select(m => new object[] { m.Name });

    private static MethodInfo Method(string name) => typeof(EmailTemplates).GetMethod(name)!;

    private static EmailMessage Render(MethodInfo method) =>
        (EmailMessage)method.Invoke(null, [.. method.GetParameters().Select(p => p.ParameterType switch
        {
            var t when t == typeof(Uri) => OneTimeLink,
            var t when t == typeof(DateTime) => When,
            var t when t == typeof(int) => 3,
            var t when t == typeof(bool) => true,
            var t when t == typeof(string) && p.Name is "to" or "oldAddress" or "newAddress" => "ana@example.com",
            var t when t == typeof(string) => (object?)Hostile,
            _ => throw new InvalidOperationException($"Unsupported parameter {p.Name}"),
        })])!;

    [TestMethod]
    public void There_is_a_template_per_notification_type()
    {
        Assert.IsGreaterThanOrEqualTo(10, Templates().Count());
    }

    [TestMethod]
    [DynamicData(nameof(Templates))]
    public void Template_parameters_never_carry_secrets(string name)
    {
        foreach (var parameter in Method(name).GetParameters())
        {
            Assert.IsFalse(
                ForbiddenParameterWords.Any(w => parameter.Name!.Contains(w, StringComparison.OrdinalIgnoreCase)),
                $"{name}({parameter.Name}): templates take a one-time `link`, never raw secrets or tokens.");
        }
    }

    [TestMethod]
    [DynamicData(nameof(Templates))]
    public void Template_renders_text_and_encoded_html(string name)
    {
        var method = Method(name);
        var message = Render(method);
        var hasLink = method.GetParameters().Any(p => p.ParameterType == typeof(Uri));

        Assert.AreEqual("ana@example.com", message.To);
        StringAssert.StartsWith(message.Subject, "Family Vault: ");
        Assert.IsFalse(message.HtmlBody.Contains("<b>Ana"), "User-provided values must be HTML-encoded.");
        Assert.IsFalse(string.IsNullOrWhiteSpace(message.TextBody));
        Assert.AreEqual(hasLink, message.TextBody.Contains("ONE-TIME-LINK-TOKEN"));
        Assert.AreEqual(hasLink, message.HtmlBody.Contains("ONE-TIME-LINK-TOKEN"));
    }

    [TestMethod]
    public void Security_notification_includes_time_device_and_ip()
    {
        var message = EmailTemplates.NewDeviceSignIn("ana@example.com", "Firefox on Windows", "203.0.113.7", When);

        StringAssert.Contains(message.TextBody, "Firefox on Windows");
        StringAssert.Contains(message.TextBody, "203.0.113.7");
        StringAssert.Contains(message.TextBody, "2026-03-09 14:05 UTC");
        StringAssert.Contains(message.TextBody, "If this wasn't you");
    }
}