using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class CorsInitialization
{
    public const string CorsPolicyName = "CorsPolicy";

    public static void ConfigureCors(this WebApplicationBuilder builder)
    {
        var corsConfig = new CorsConfig(builder.Configuration);
        corsConfig.Validate();
        builder.Services.AddSingleton(corsConfig);

        builder.Services.AddCors(options =>
        {
            options.AddPolicy(CorsPolicyName, policy =>
            {
                policy.WithOrigins(corsConfig.AllowedOrigins);

                if (corsConfig.AllowedMethods.Length == 1 && corsConfig.AllowedMethods[0] == "*")
                    policy.AllowAnyMethod();
                else
                    policy.WithMethods(corsConfig.AllowedMethods);

                if (corsConfig.AllowedHeaders.Length == 1 && corsConfig.AllowedHeaders[0] == "*")
                    policy.AllowAnyHeader();
                else
                    policy.WithHeaders(corsConfig.AllowedHeaders);

                if (corsConfig.AllowCredentials)
                    policy.AllowCredentials();
            });
        });
    }
}