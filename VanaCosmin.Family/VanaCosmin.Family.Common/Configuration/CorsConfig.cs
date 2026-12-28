using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class CorsConfig
{
    public const string SectionName = "CorsConfig";

    public CorsConfig()
    {
    }

    public CorsConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public string[] AllowedOrigins { get; set; } = [];
    public string[] AllowedMethods { get; set; } = [];
    public string[] AllowedHeaders { get; set; } = [];
    public bool AllowCredentials { get; set; }

    public void Validate()
    {
        foreach (var origin in AllowedOrigins)
        {
            if (origin.Contains('*'))
                throw new InvalidOperationException($"{SectionName}:AllowedOrigins must list exact origins; '{origin}' contains a wildcard.");

            if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)
                || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
                || uri.PathAndQuery != "/"
                || origin.EndsWith('/'))
                throw new InvalidOperationException($"{SectionName}:AllowedOrigins entry '{origin}' is not an origin like https://app.example.com.");
        }
    }
}