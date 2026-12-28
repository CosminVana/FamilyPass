using Serilog;
using Serilog.AspNetCore;

namespace VanaCosmin.Family.Api.Logging;

public static class RequestLogging
{
    public static readonly string[] HeaderAllowList =
        ["Accept", "Content-Type", "Content-Length", "User-Agent", "Origin", "X-Correlation-Id", "X-Requested-With"];

    public static void Configure(RequestLoggingOptions options, IServiceProvider services)
    {
        options.Logger = services.GetRequiredService<Serilog.ILogger>();

        options.EnrichDiagnosticContext = (diagnosticContext, httpContext) =>
        {
            var headers = HeaderAllowList
                .Where(name => httpContext.Request.Headers.ContainsKey(name))
                .ToDictionary(name => name, name => httpContext.Request.Headers[name].ToString());

            diagnosticContext.Set("RequestHeaders", headers);
            diagnosticContext.Set("ClientIp", httpContext.Connection.RemoteIpAddress?.ToString());
        };
    }
}