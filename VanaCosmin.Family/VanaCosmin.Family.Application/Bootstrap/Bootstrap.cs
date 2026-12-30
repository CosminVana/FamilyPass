using Cortex.Mediator.Commands;
using Cortex.Mediator.Queries;
using Microsoft.Extensions.DependencyInjection;
using System.Reflection;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Maintenance;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Families.Maintenance;
using VanaCosmin.Family.Application.Items.Maintenance;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Vaults.Maintenance;
using VanaCosmin.Family.Common;

namespace VanaCosmin.Family.Application.Bootstrap;

public static class ServiceBuilderExtensions
{
    public static void RegisterApplicationServices(this IServiceCollection services)
    {
        services
            .Scan(scan => scan
            .FromAssemblies(Assembly.GetExecutingAssembly())
            .AddClasses(t => t.WithAttribute<MapServiceDependency>())
            .AsImplementedInterfaces()
            .WithScopedLifetime());

        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandEmailDispatchBehavior<,>));
        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandCurrentUserBehavior<,>));
        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandStepUpBehavior<,>));
        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandAuthKeyBehavior<,>));
        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandValidationBehavior<,>));
        services.AddTransient(typeof(ICommandPipelineBehavior<,>), typeof(CommandEmailLimitBehavior<,>));
        services.AddTransient(typeof(IQueryPipelineBehavior<,>), typeof(QueryCurrentUserBehavior<,>));
        services.AddTransient(typeof(IQueryPipelineBehavior<,>), typeof(QueryValidationBehavior<,>));

        services.AddSingleton<AccountKeyProtector>();
        services.AddScoped<ServerKeyCheck>();
        services.AddSingleton<TokenService>();
        services.AddSingleton<EmailLimiter>();
        services.AddScoped<RegistrationIdReservations>();
        services.AddScoped<RefreshTokenService>();
        services.AddScoped<EmailConfirmationService>();
        services.AddScoped<UnconfirmedAccountRemover>();
        services.AddMemoryCache();
        services.AddScoped<SessionValidator>();
        services.AddScoped<AccountEraser>();

        services.AddScoped<IMaintenanceJob, AuditLogRetentionJob>();
        services.AddScoped<IMaintenanceJob, AuditRequestInfoRetentionJob>();
        services.AddScoped<IMaintenanceJob, EmailCounterCleanupJob>();
        services.AddScoped<IMaintenanceJob, FamilyInvitationCleanupJob>();
        services.AddScoped<IMaintenanceJob, RefreshTokenCleanupJob>();
        services.AddScoped<IMaintenanceJob, ReservedRegistrationIdCleanupJob>();
        services.AddScoped<IMaintenanceJob, UnconfirmedAccountCleanupJob>();
        services.AddScoped<IMaintenanceJob, TrashPurgeJob>();
        services.AddScoped<VaultAccessExpiryJob>();
    }
}