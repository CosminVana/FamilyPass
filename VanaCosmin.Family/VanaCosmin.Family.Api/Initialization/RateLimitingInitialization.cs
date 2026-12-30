using System.Globalization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using VanaCosmin.Family.Api.Middleware;
using VanaCosmin.Family.Api.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class RateLimitingInitialization
{
    public const string AuthPolicy = "auth";
    public const string LookupPolicy = "lookup";
    public const string DefaultPolicy = "default";
    public const string LargePolicy = "large";

    public static void ConfigureRateLimiting(this WebApplicationBuilder builder)
    {
        var config = new RateLimitConfig(builder.Configuration);
        config.Validate();
        builder.Services.AddSingleton(config);
        var requestLimits = new RequestLimitsConfig(builder.Configuration);

        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (context, cancellationToken) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter =
                        Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
                }

                await context.HttpContext.Response.WriteAsJsonAsync(
                    CommandResponse.Failed(TooManyRequestsException.DefaultMessage), cancellationToken);
            };

            options.GlobalLimiter = PartitionedRateLimiter.CreateChained(
                PartitionedRateLimiter.Create<HttpContext, string>(context => IsAuth(context)
                    ? PerMinute($"{AuthPolicy}:ip:{ClientIp(context)}", config.AuthPerIpPerMinute)
                    : RateLimitPartition.GetNoLimiter(string.Empty)),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsAuth(context) && context.Items[AuthRequestBodyMiddleware.EmailItemKey] is string email
                        ? PerMinute($"{AuthPolicy}:email:{email}", config.AuthPerEmailPerMinute)
                        : RateLimitPartition.GetNoLimiter(string.Empty)),
                PartitionedRateLimiter.Create<HttpContext, string>(context =>
                    IsResendConfirmation(context) && context.Items[AuthRequestBodyMiddleware.EmailItemKey] is string email
                        ? RateLimitPartition.GetFixedWindowLimiter($"{AuthPolicy}:resend-confirmation:{email}", _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = 1,
                            Window = TimeSpan.FromSeconds(config.ConfirmationResendSeconds),
                            QueueLimit = 0,
                        })
                        : RateLimitPartition.GetNoLimiter(string.Empty)),
                PartitionedRateLimiter.Create<HttpContext, string>(context => !IsAuth(context)
                    ? PerMinute($"{DefaultPolicy}:{UserOrIp(context)}", config.DefaultPerUserPerMinute)
                    : RateLimitPartition.GetNoLimiter(string.Empty)),
                PartitionedRateLimiter.Create<HttpContext, string>(context => IsLargeChange(context, requestLimits)
                    ? AtOnce($"{LargePolicy}:{UserOrIp(context)}", 1, 0)
                    : RateLimitPartition.GetNoLimiter(string.Empty)),
                PartitionedRateLimiter.Create<HttpContext, string>(context => IsLargeChange(context, requestLimits)
                    ? AtOnce(LargePolicy, requestLimits.MaxConcurrentLargeRequests, requestLimits.LargeRequestQueueLimit)
                    : RateLimitPartition.GetNoLimiter(string.Empty)));

            options.AddPolicy(LookupPolicy, context => PerMinute($"{LookupPolicy}:{UserOrIp(context)}", config.LookupPerUserPerMinute));
        });
    }

    internal static bool IsAuth(HttpContext context) =>
        context.Request.Path.StartsWithSegments("/auth")
        && !context.Request.Path.StartsWithSegments("/auth/refresh")
        && !context.Request.Path.StartsWithSegments("/auth/logout");

    private static bool IsResendConfirmation(HttpContext context) =>
        HttpMethods.IsPost(context.Request.Method) && context.Request.Path.StartsWithSegments("/auth/confirm-email/resend");

    private static bool IsLargeChange(HttpContext context, RequestLimitsConfig config) =>
        context.User.Identity?.IsAuthenticated == true && RequestSizeLimitMiddleware.IsLarge(context, config);

    private static RateLimitPartition<string> AtOnce(string key, int permits, int queueLimit) =>
        RateLimitPartition.GetConcurrencyLimiter(key, _ => new ConcurrencyLimiterOptions
        {
            PermitLimit = permits,
            QueueLimit = queueLimit,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
        });

    private static string ClientIp(HttpContext context) => ClientNetwork.Of(context.Connection.RemoteIpAddress);

    private static string UserOrIp(HttpContext context) =>
        context.User.FindFirstValue(ClaimTypes.NameIdentifier) is { } userId ? $"user:{userId}" : $"ip:{ClientIp(context)}";

    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permits,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        });
}