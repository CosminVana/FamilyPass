using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Http.Metadata;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Middleware;

public class RequestSizeLimitMiddleware(RequestDelegate next, RequestLimitsConfig config)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var limit = context.GetEndpoint()?.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize
            ?? config.MaxRequestBodyBytes;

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
}