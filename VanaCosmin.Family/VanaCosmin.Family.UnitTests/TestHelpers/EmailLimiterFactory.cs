using Microsoft.Extensions.DependencyInjection;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class EmailLimiterFactory
{
    public static EmailLimiter Create(SqliteDbContextFactory database, EmailLimitsConfig limits, TimeProvider time)
    {
        var services = new ServiceCollection();
        services.AddScoped<IApplicationDbContext>(_ => database.CreateContext());
        return new EmailLimiter(services.BuildServiceProvider().GetRequiredService<IServiceScopeFactory>(), limits, time);
    }
}