using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Initialization;

public static class ItemsInitialization
{
    public static void ConfigureItems(this WebApplicationBuilder builder)
    {
        var itemsConfig = new ItemsConfig(builder.Configuration);
        itemsConfig.Validate();
        builder.Services.AddSingleton(itemsConfig);
    }
}