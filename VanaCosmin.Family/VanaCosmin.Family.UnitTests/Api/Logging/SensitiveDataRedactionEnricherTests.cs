using Serilog.Events;
using Serilog.Parsing;
using VanaCosmin.Family.Api.Logging;

namespace VanaCosmin.Family.UnitTests.Api.Logging;

[TestClass]
public class SensitiveDataRedactionEnricherTests
{
    private static LogEvent Event(params LogEventProperty[] properties) =>
        new(DateTimeOffset.UtcNow, LogEventLevel.Information, null, new MessageTemplateParser().Parse("x"), properties);

    [TestMethod]
    [DataRow("Authorization")]
    [DataRow("Cookie")]
    [DataRow("Set-Cookie")]
    [DataRow("X-Auth-Key")]
    [DataRow("password")]
    [DataRow("RefreshToken")]
    [DataRow("client_secret")]
    public void Sensitive_names_are_detected(string name)
    {
        Assert.IsTrue(SensitiveDataRedactionEnricher.IsSensitive(name));
    }

    [TestMethod]
    [DataRow("Email")]
    [DataRow("RequestPath")]
    [DataRow("User-Agent")]
    [DataRow("CorrelationId")]
    public void Ordinary_names_are_kept(string name)
    {
        Assert.IsFalse(SensitiveDataRedactionEnricher.IsSensitive(name));
    }

    [TestMethod]
    public void Redacts_top_level_and_nested_values_only()
    {
        var logEvent = Event(
            new LogEventProperty("Password", new ScalarValue("p")),
            new LogEventProperty("Path", new ScalarValue("/auth/login")),
            new LogEventProperty("RequestHeaders", new DictionaryValue(
            [
                new(new ScalarValue("Cookie"), new ScalarValue("c")),
                new(new ScalarValue("Accept"), new ScalarValue("json")),
            ])),
            new LogEventProperty("Body", new StructureValue([new LogEventProperty("Inner", new StructureValue([new LogEventProperty("AuthKey", new ScalarValue("k"))]))])));

        new SensitiveDataRedactionEnricher().Enrich(logEvent, null!);

        var rendered = string.Join(' ', logEvent.Properties.Select(p => $"{p.Key}={p.Value}"));
        Assert.IsFalse(rendered.Contains("\"p\"") || rendered.Contains("\"c\"") || rendered.Contains("\"k\""), rendered);
        StringAssert.Contains(rendered, "/auth/login");
        StringAssert.Contains(rendered, "json");
    }
}