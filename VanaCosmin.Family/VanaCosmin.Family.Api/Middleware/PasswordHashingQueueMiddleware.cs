using System.Threading.RateLimiting;
using VanaCosmin.Family.Api.Filters;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Middleware;

public sealed class PasswordHashingQueueMiddleware(RequestDelegate next, PasswordHashingConfig config) : IDisposable
{
    public const int RetryAfterSeconds = 10;

    private readonly ConcurrencyLimiter _limiter = new(new ConcurrencyLimiterOptions
    {
        PermitLimit = config.MaxConcurrentHashes,
        QueueLimit = config.QueueLimit,
        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
    });

    public async Task InvokeAsync(HttpContext context)
    {
        if (context.GetEndpoint()?.Metadata.GetMetadata<HashesPasswordAttribute>() is null)
        {
            await next(context);
            return;
        }

        await ReceiveBodyAsync(context);

        using var lease = await _limiter.AcquireAsync(1, context.RequestAborted);
        if (!lease.IsAcquired)
        {
            context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
            context.Response.Headers.RetryAfter = RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
            await context.Response.WriteAsJsonAsync(CommandResponse.Failed(TooManyRequestsException.DefaultMessage), context.RequestAborted);
            return;
        }

        await next(context);
    }

    private static async Task ReceiveBodyAsync(HttpContext context)
    {
        context.Request.EnableBuffering();
        await context.Request.Body.CopyToAsync(Stream.Null, context.RequestAborted);
        context.Request.Body.Position = 0;
    }

    public void Dispose() => _limiter.Dispose();
}