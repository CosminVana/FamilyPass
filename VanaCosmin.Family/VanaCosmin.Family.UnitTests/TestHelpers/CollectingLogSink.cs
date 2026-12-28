using Serilog.Core;
using Serilog.Events;
using System.Collections.Concurrent;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class CollectingLogSink : ILogEventSink
{
    public ConcurrentQueue<LogEvent> Events { get; } = new();

    public void Emit(LogEvent logEvent) => Events.Enqueue(logEvent);

    public string Everything() => string.Join('\n', Events.Select(e =>
        $"{e.RenderMessage()} {e.Exception} {string.Join(' ', e.Properties.Select(p => $"{p.Key}={p.Value}"))}"));
}