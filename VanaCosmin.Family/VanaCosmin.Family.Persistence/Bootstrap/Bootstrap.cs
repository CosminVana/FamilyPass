using Microsoft.Extensions.DependencyInjection;
using System.Reflection;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;

namespace VanaCosmin.Family.Persistence.Bootstrap;

public static class ServiceBuilderExtensions
{
    public static void RegisterPersistenceServices(this IServiceCollection services)
    {
        services
            .Scan(scan => scan
            .FromAssemblies(Assembly.GetExecutingAssembly())
            .AddClasses(t => t.WithAttribute<MapServiceDependency>())
            .AsImplementedInterfaces()
            .WithScopedLifetime());

        services.AddScoped<IApplicationDbContext>(provider => provider.GetRequiredService<ApplicationDbContext>());
    }
}