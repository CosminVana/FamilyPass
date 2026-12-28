using System.Text.Json;

namespace VanaCosmin.Family.Api.Middleware;

public class AuthEmailExtractionMiddleware(RequestDelegate next)
{
    public const string ItemKey = "RateLimit.Email";
    private const int MaxInspectedBytes = 16 * 1024;

    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (HttpMethods.IsPost(request.Method)
            && request.Path.StartsWithSegments("/auth")
            && request.HasJsonContentType()
            && request.ContentLength is null or (> 0 and <= MaxInspectedBytes))
        {
            request.EnableBuffering();
            try
            {
                using var document = await JsonDocument.ParseAsync(request.Body, cancellationToken: context.RequestAborted);
                if (document.RootElement.ValueKind == JsonValueKind.Object)
                {
                    foreach (var property in document.RootElement.EnumerateObject())
                    {
                        if (property.NameEquals("email") || property.Name.Equals("email", StringComparison.OrdinalIgnoreCase))
                        {
                            if (property.Value.ValueKind == JsonValueKind.String)
                                context.Items[ItemKey] = property.Value.GetString()!.Trim().ToUpperInvariant();
                            break;
                        }
                    }
                }
            }
            catch (JsonException)
            {
            }
            finally
            {
                request.Body.Position = 0;
            }
        }

        await next(context);
    }
}