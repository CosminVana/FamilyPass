using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class RequestLimitsInitialization
{
    public static void ConfigureRequestLimits(this WebApplicationBuilder builder)
    {
        var config = new RequestLimitsConfig(builder.Configuration);
        config.Validate();
        builder.Services.AddSingleton(config);
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = config.MaxRequestBodyBytes);
    }
}