using Microsoft.AspNetCore.Http.Features;
using Microsoft.Net.Http.Headers;
using System.Text.Json;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Middleware;

public class AuthRequestBodyMiddleware(RequestDelegate next)
{
    public const string EmailItemKey = "RateLimit.Email";
    public const int MaxBodyBytes = 16 * 1024;
    public const int MaxRegistrationBodyBytes = 192 * 1024;
    public const string InvalidRequest = "The request is not valid.";

    private static readonly JsonDocumentOptions JsonOptions = new() { AllowDuplicateProperties = false };

    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (!HttpMethods.IsPost(request.Method) || !RateLimitingInitialization.IsAuth(context) || !HasBody(context))
        {
            await next(context);
            return;
        }

        if (!IsApplicationJson(request))
        {
            await RefuseAsync(context, StatusCodes.Status415UnsupportedMediaType, "Send the request as application/json.");
            return;
        }

        var limit = request.Path.StartsWithSegments("/auth/register") ? MaxRegistrationBodyBytes : MaxBodyBytes;
        request.EnableBuffering();
        if (!await FitsAsync(request, limit, context.RequestAborted))
        {
            await RefuseAsync(context, StatusCodes.Status413PayloadTooLarge, $"The request body is larger than {limit} bytes.");
            return;
        }

        if (!await TryReadEmailAsync(context))
        {
            await RefuseAsync(context, StatusCodes.Status400BadRequest, InvalidRequest);
            return;
        }

        await next(context);
    }

    private static bool HasBody(HttpContext context) =>
        context.Request.ContentLength is not (null or 0)
        || (context.Request.ContentLength is null && context.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody != false);

    private static bool IsApplicationJson(HttpRequest request) =>
        MediaTypeHeaderValue.TryParse(request.ContentType, out var type)
        && type.MediaType.Equals("application/json", StringComparison.OrdinalIgnoreCase);

    private static async Task<bool> FitsAsync(HttpRequest request, int limit, CancellationToken cancellationToken)
    {
        if (request.ContentLength > limit)
            return false;

        var buffer = new byte[4096];
        long total = 0;
        int read;
        while ((read = await request.Body.ReadAsync(buffer, cancellationToken)) > 0)
        {
            total += read;
            if (total > limit)
                return false;
        }

        request.Body.Position = 0;
        return true;
    }

    private static async Task<bool> TryReadEmailAsync(HttpContext context)
    {
        var body = context.Request.Body;
        try
        {
            using var document = await JsonDocument.ParseAsync(body, JsonOptions, context.RequestAborted);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
                return false;

            var emails = document.RootElement.EnumerateObject()
                .Where(p => p.Name.Equals("email", StringComparison.OrdinalIgnoreCase))
                .Select(p => p.Value)
                .ToList();
            if (emails.Count == 0)
                return true;
            if (emails.Count > 1 || emails[0].ValueKind != JsonValueKind.String)
                return false;

            var email = emails[0].GetString()!.Trim();
            if (email.Any(c => c is <= ' ' or > '~'))
                return false;

            context.Items[EmailItemKey] = email.ToUpperInvariant();
            return true;
        }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException)
        {
            return false;
        }
        finally
        {
            body.Position = 0;
        }
    }

    private static Task RefuseAsync(HttpContext context, int statusCode, string message)
    {
        context.Response.StatusCode = statusCode;
        return context.Response.WriteAsJsonAsync(CommandResponse.Failed(message), context.RequestAborted);
    }
}