using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.Api.Initialization;

public static class DbContextInitialization
{
    public static void ConfigureDbContext(this WebApplicationBuilder builder)
    {
        string? connectionString = builder.Configuration.GetConnectionString("ApplicationDbContext");

        var sensitiveDataLogging = ProductionSettings.SensitiveDataLoggingEnabled(builder.Environment, builder.Configuration);

        builder.Services.AddDbContext<ApplicationDbContext>(options =>
        {
            options.UseSqlServer(connectionString, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));
            if (sensitiveDataLogging)
                options.EnableSensitiveDataLogging();
        });
    }
}