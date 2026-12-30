using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Http.Metadata;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Middleware;

public class RequestSizeLimitMiddleware(RequestDelegate next, RequestLimitsConfig config)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var limit = LimitOf(context, config);

        var feature = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false })
            feature.MaxRequestBodySize = limit;

        if (context.Request.ContentLength > limit)
        {
            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            await context.Response.WriteAsJsonAsync(CommandResponse.Failed($"The request body is larger than {limit} bytes."), CancellationToken.None);
            return;
        }

        await next(context);
    }

    internal static bool IsLarge(HttpContext context, RequestLimitsConfig config) =>
        (context.Request.ContentLength ?? LimitOf(context, config)) > config.LargeRequestBytes;

    private static long LimitOf(HttpContext context, RequestLimitsConfig config) =>
        context.GetEndpoint()?.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize
            ?? config.MaxRequestBodyBytes;
}