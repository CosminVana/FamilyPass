using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System.Threading.Channels;
using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public sealed class BackgroundEmailOutbox(IEmailTransport transport, DailyEmailCounter counter, ILogger<BackgroundEmailOutbox> logger)
    : BackgroundService, IEmailOutbox
{
    public static readonly TimeSpan ShutdownGrace = TimeSpan.FromSeconds(10);

    private readonly Channel<EmailMessage> _channel =
        Channel.CreateUnbounded<EmailMessage>(new UnboundedChannelOptions { SingleReader = true });

    public Task PostAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        counter.AddQueued();
        if (!_channel.Writer.TryWrite(message))
            logger.LogError("Email \"{Subject}\" was not queued: the API is stopping.", message.Subject);
        return Task.CompletedTask;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var message in _channel.Reader.ReadAllAsync(stoppingToken))
                await SendAsync(message, stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        _channel.Writer.TryComplete();
        await base.StopAsync(cancellationToken);

        using var grace = new CancellationTokenSource(ShutdownGrace);
        while (_channel.Reader.TryRead(out var message) && !grace.IsCancellationRequested)
            await SendAsync(message, grace.Token);
    }

    private async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        await counter.SaveAsync();
        try
        {
            await transport.SendAsync(message, cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Sending email \"{Subject}\" failed.", message.Subject);
        }
    }
}