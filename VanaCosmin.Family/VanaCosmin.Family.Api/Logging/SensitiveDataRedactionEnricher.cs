using Serilog.Core;
using Serilog.Events;

namespace VanaCosmin.Family.Api.Logging;

public sealed class SensitiveDataRedactionEnricher : ILogEventEnricher
{
    public const string Redacted = "[REDACTED]";

    private static readonly string[] SensitiveNameParts =
        ["authorization", "cookie", "authkey", "password", "token", "secret", "apikey", "ciphertext", "payload"];

    public void Enrich(LogEvent logEvent, ILogEventPropertyFactory propertyFactory)
    {
        foreach (var (name, value) in logEvent.Properties.ToArray())
        {
            var redacted = IsSensitive(name) ? new ScalarValue(Redacted) : Redact(value);
            if (!ReferenceEquals(redacted, value))
                logEvent.AddOrUpdateProperty(new LogEventProperty(name, redacted));
        }
    }

    public static bool IsSensitive(string name)
    {
        var normalized = name.Replace("-", string.Empty).Replace("_", string.Empty);
        return SensitiveNameParts.Any(part => normalized.Contains(part, StringComparison.OrdinalIgnoreCase));
    }

    private static LogEventPropertyValue Redact(LogEventPropertyValue value) => value switch
    {
        StructureValue structure when structure.Properties.Any(p => IsSensitive(p.Name) || !ReferenceEquals(Redact(p.Value), p.Value)) =>
            new StructureValue(structure.Properties.Select(p => new LogEventProperty(p.Name, IsSensitive(p.Name) ? new ScalarValue(Redacted) : Redact(p.Value))), structure.TypeTag),
        DictionaryValue dictionary when dictionary.Elements.Any(e => e.Key.Value is string key && IsSensitive(key) || !ReferenceEquals(Redact(e.Value), e.Value)) =>
            new DictionaryValue(dictionary.Elements.Select(e => new KeyValuePair<ScalarValue, LogEventPropertyValue>(e.Key,
                e.Key.Value is string key && IsSensitive(key) ? new ScalarValue(Redacted) : Redact(e.Value)))),
        SequenceValue sequence when sequence.Elements.Any(e => !ReferenceEquals(Redact(e), e)) =>
            new SequenceValue(sequence.Elements.Select(Redact)),
        _ => value,
    };
}