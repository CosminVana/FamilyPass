using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Bootstrap;

namespace VanaCosmin.Family.Api.Initialization;

public static class ServerKeyInitialization
{
    public static void ConfigureServerKey(this WebApplicationBuilder builder) =>
        builder.Services.RegisterServerKey(new ServerKeyConfig(builder.Configuration));
}