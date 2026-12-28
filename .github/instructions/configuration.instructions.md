---
applyTo: "**/*{Config,Initialization,Bootstrap,appsettings,MapServiceDependency}*.{cs,json}"
---

# Configuration & Dependency Injection

## Configuration Binding

Configuration classes use **constructor-based binding** from `IConfiguration`. This pattern allows configuration to be injected as a strongly-typed singleton.

### Creating a Configuration Class

Place configuration classes in `VanaCosmin.Family.Common/Configuration`:

```csharp
using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class MyFeatureConfig
{
    public MyFeatureConfig(IConfiguration configuration)
    {
        configuration.GetSection("MyFeatureConfig").Bind(this);
    }

    public string Setting1 { get; set; }
    public int Setting2 { get; set; }
    public bool IsEnabled { get; set; }
}
```

### Adding Configuration to appsettings.json

```json
{
  "MyFeatureConfig": {
    "setting1": "value",
    "setting2": 100,
    "isEnabled": true
  }
}
```

**Note:** Property names in JSON use camelCase, while C# properties use PascalCase. The binding handles this automatically.

### Registering Configuration

Register the configuration as a singleton in the API initialization (typically in `VanaCosmin.Family.Api/Initialization/`):

```csharp
public static void ConfigureMyFeature(this WebApplicationBuilder builder)
{
    var config = new MyFeatureConfig(builder.Configuration);
    builder.Services.AddSingleton(config);
    
    // Use config for additional setup if needed...
}
```

Then call from `Program.cs`:

```csharp
builder.ConfigureMyFeature();
```

### Using Configuration in Services

Inject the configuration class directly via constructor:

```csharp
public class MyService(MyFeatureConfig config)
{
    public void DoSomething()
    {
        if (config.IsEnabled)
        {
            // Use config.Setting1, config.Setting2...
        }
    }
}
```

**Key benefits of this pattern:**
- Strongly-typed configuration with IntelliSense support
- Single point of binding from `IConfiguration`
- Configuration available immediately at startup for initialization
- Easy to inject into any service as a singleton

## Dependency Injection

Use the `[MapServiceDependency]` attribute from `VanaCosmin.Family.Common` to auto-register services:

```csharp
using VanaCosmin.Family.Common;

[MapServiceDependency(nameof(MyService))]
public class MyService : IMyService
{
    // Implementation
}
```

Services are automatically scanned and registered via Scrutor in Bootstrap classes.
