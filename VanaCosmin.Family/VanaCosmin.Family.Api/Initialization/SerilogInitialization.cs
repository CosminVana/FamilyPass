using Serilog;
using Serilog.Core;
using Serilog.Events;
using Serilog.Sinks.MSSqlServer;
using VanaCosmin.Family.Api.Logging;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class SerilogInitialization
{
    public static void ConfigureSerilog(this WebApplicationBuilder builder)
    {
        var loggingConfig = new LoggingConfig(builder.Configuration);
        loggingConfig.Validate();
        builder.Services.AddSingleton(loggingConfig);

        builder.Host.UseSerilog((context, services, configuration) =>
        {
            configuration
                .MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
                .MinimumLevel.Override("Microsoft.EntityFrameworkCore", LogEventLevel.Warning)
                .MinimumLevel.Override("System.Net.Http.HttpClient", LogEventLevel.Warning)
                .ReadFrom.Configuration(context.Configuration)
                .ReadFrom.Services(services)
                .Enrich.FromLogContext()
                .Enrich.WithMachineName()
                .Enrich.With<ExceptionDataEnricher>()
                .Enrich.With<SensitiveDataRedactionEnricher>()
                .WriteTo.Console();

            if (loggingConfig.WriteToDatabase)
            {
                configuration.WriteTo.MSSqlServer(
                    connectionString: context.Configuration.GetConnectionString("ApplicationDbContext"),
                    sinkOptions: new MSSqlServerSinkOptions
                    {
                        TableName = LoggingConfig.TableName,
                        AutoCreateSqlTable = true
                    },
                    columnOptions: GetColumnOptions());
            }
        },
        preserveStaticLogger: true);
    }

    private static ColumnOptions GetColumnOptions()
    {
        var options = new ColumnOptions();
        options.Store.Remove(StandardColumn.Properties);
        options.Store.Remove(StandardColumn.MessageTemplate);
        options.Store.Add(StandardColumn.TraceId);
        options.Store.Add(StandardColumn.SpanId);
        options.AdditionalColumns =
        [
            new SqlColumn { ColumnName = "MachineName", DataType = System.Data.SqlDbType.NVarChar, DataLength = 100 },
            new SqlColumn { ColumnName = "Logger", PropertyName = "SourceContext", DataType = System.Data.SqlDbType.NVarChar, DataLength = 255 },
            new SqlColumn { ColumnName = "CallStack", DataType = System.Data.SqlDbType.NVarChar },
            new SqlColumn { ColumnName = "ExceptionSource", DataType = System.Data.SqlDbType.NVarChar, DataLength = 255 },
        ];
        return options;
    }
}

internal class ExceptionDataEnricher : ILogEventEnricher
{
    public void Enrich(LogEvent logEvent, ILogEventPropertyFactory propertyFactory)
    {
        if (logEvent.Exception is null)
            return;

        logEvent.AddPropertyIfAbsent(
            propertyFactory.CreateProperty("CallStack", logEvent.Exception.StackTrace ?? string.Empty));
        logEvent.AddPropertyIfAbsent(
            propertyFactory.CreateProperty("ExceptionSource", logEvent.Exception.Source ?? string.Empty));
    }
}