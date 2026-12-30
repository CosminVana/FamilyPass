---
applyTo: "**/*{DbContext,Entities,Enums,Migration}*.cs"
---

# Data Access & Entity Conventions

## Data Access Pattern

This project uses `IApplicationDbContext` (a thin interface over `DbContext`) instead of a generic repository pattern. Handlers interact with `DbSet<T>` directly.

### Application Layer (Interface)

The interface is defined in `VanaCosmin.Family.Application/Shared/Services/Interfaces/IApplicationDbContext.cs`:

```csharp
public interface IApplicationDbContext
{
    DbSet<Product> Products { get; set; }
    Task SaveChangesAsync(CancellationToken cancellationToken);
}
```

When adding new entities, add a `DbSet<T>` property to both `IApplicationDbContext` and `ApplicationDbContext`.

### Persistence Layer (Implementation)

`ApplicationDbContext` in `VanaCosmin.Family.Persistence` implements `IApplicationDbContext`:

```csharp
public class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : DbContext(options), IApplicationDbContext
{
    public DbSet<Product> Products { get; set; }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        ConfigureProduct(builder);
        base.OnModelCreating(builder);
    }

    private static void ConfigureProduct(ModelBuilder builder) => builder.Entity<Product>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Name).HasMaxLength(100).IsRequired();
    });
}
```

## Entity Conventions

Entities go in `VanaCosmin.Family.Domain/Entities`:

- **Entities.cs** — All domain entities
- **Enums.cs** — All enumerations used by entities

```csharp
// In Entities.cs
namespace VanaCosmin.Family.Domain.Entities;

public class Product
{
    public Guid Id { get; set; }
    public string Name { get; set; }
    public ProductStatus Status { get; set; }
}

// In Enums.cs
namespace VanaCosmin.Family.Domain.Entities;

public enum ProductStatus
{
    Draft,
    Active,
    Discontinued
}
```

## Database Migrations

After modifying entities or DbContext configuration, **add a migration yourself** — do not leave it to the user. Migrations live in `VanaCosmin.Family.Persistence/Migrations`.

Run from the `VanaCosmin.Family/` solution folder (requires the `dotnet-ef` global tool in the same version as EF Core in `Directory.Packages.props`):

```powershell
dotnet ef migrations add <DescriptiveName> -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api
```

Rules:

- Use a short, descriptive PascalCase name (e.g., `AddProductStatus`), never generic names like `Update1`.
- Add exactly one migration per logical model change, only when the model actually changed (check with `dotnet ef migrations has-pending-model-changes -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api`).
- Never hand-edit the generated `*.Designer.cs` or `ApplicationDbContextModelSnapshot.cs`. To undo an unapplied migration, use `dotnet ef migrations remove` with the same `-p`/`-s` arguments.
- Review the generated migration for unintended changes (e.g., data-losing column drops or renames that EF detected as drop + add) and mention anything destructive to the user.
- Applying migrations (`dotnet ef database update ...`) is allowed against the local development database when needed to run or verify the application. Never run it against any non-local database, and never generate SQL scripts or touch deployed environments unless explicitly asked.
