using Microsoft.Extensions.Logging;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public sealed class DailyEmailCounter(
    EmailLimiter limiter,
    EmailLimitsConfig limits,
    IEmailTransport transport,
    ILogger<DailyEmailCounter> logger)
{
    public void AddQueued() => limiter.AddQueued();

    public async Task SaveAsync()
    {
        try
        {
            if (await limiter.SaveQueuedAndCheckDailyLimitReachedAsync(CancellationToken.None))
                await AlertAsync();
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Counting the sent emails failed.");
        }
    }

    private async Task AlertAsync()
    {
        logger.LogError("The daily limit of {DailyLimit} emails is reached. Invitations and email changes are refused until midnight UTC.",
            limits.DailyLimit);
        if (!string.IsNullOrWhiteSpace(limits.AlertAddress))
            await transport.SendAsync(EmailTemplates.DailyEmailLimitReached(limits.AlertAddress, limits.DailyLimit), CancellationToken.None);
    }
}