using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using VanaCosmin.Family.Application.Account.Services;

namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

public class ServerKeyStartupCheck(IServiceScopeFactory scopeFactory) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ServerKeyCheck>().RunAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}