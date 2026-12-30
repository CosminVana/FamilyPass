using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class FrontendConfig
{
    public const string SectionName = "FrontendConfig";

    public FrontendConfig()
    {
    }

    public FrontendConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public string BaseUrl { get; set; } = string.Empty;

    public void Validate()
    {
        if (!Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
            || uri.PathAndQuery != "/"
            || BaseUrl.EndsWith('/'))
            throw new InvalidOperationException($"{SectionName}:BaseUrl must be an origin like https://app.example.com.");
    }

    public Uri Link(string path, IEnumerable<KeyValuePair<string, string?>> values)
    {
        var builder = new UriBuilder(new Uri(BaseUrl)) { Path = path };
        builder.Fragment = string.Join('&', values.Select(p => $"{Uri.EscapeDataString(p.Key)}={Uri.EscapeDataString(p.Value ?? string.Empty)}"));
        return builder.Uri;
    }
}