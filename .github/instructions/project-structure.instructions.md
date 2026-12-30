---
applyTo: "VanaCosmin.Family/VanaCosmin.Family.Application/**/*.cs,VanaCosmin.Family/VanaCosmin.Family.Domain/**/*.cs,VanaCosmin.Family/VanaCosmin.Family.Api/**/*.cs"
---

# Project Structure & Feature Organization

## Vertical Slice Architecture

The Application layer is organized by **vertical slices** (features), not by technical concerns. Each feature folder contains all related commands, queries, handlers, and DTOs together. Each command/query gets its **own subfolder** containing both the command/query class and its handler.

```
VanaCosmin.Family.Application/
├── Product/
│   ├── Commands/
│   │   ├── CreateProduct/
│   │   │   ├── CreateProductCommand.cs          (command + validator)
│   │   │   └── CreateProductCommandHandler.cs
│   │   ├── UpdateProduct/
│   │   │   ├── UpdateProductCommand.cs          (command + validator)
│   │   │   └── UpdateProductCommandHandler.cs
│   │   └── DeleteProduct/
│   │       ├── DeleteProductCommand.cs          (command + validator)
│   │       └── DeleteProductCommandHandler.cs
│   ├── Queries/
│   │   ├── GetProduct/
│   │   │   ├── GetProductQuery.cs
│   │   │   └── GetProductQueryHandler.cs
│   │   └── GetProducts/
│   │       ├── GetProductsQuery.cs              (query + validator + filter class)
│   │       └── GetProductsQueryHandler.cs
│   ├── Dto/
│   │   └── ProductDto.cs
│   └── Services/
│       └── ProductPricingService.cs
├── Order/
│   ├── Commands/
│   ├── Queries/
│   ├── Dto/
│   └── Services/
└── Shared/
    ├── Services/
    │   └── Interfaces/
    │       ├── IApplicationDbContext.cs
    │       ├── ICurrentUserService.cs
    │       └── IEmailService.cs
    └── Dto/
        ├── CollectionRequest.cs
        └── CollectionResponse.cs
```

**Key principles:**
- Each feature is self-contained in its own folder
- Each command/query has its **own subfolder** with the handler alongside it
- Commands, queries, handlers, and DTOs for a feature stay together
- **Shared folder** contains items used across multiple features (common services, shared DTOs, etc.)
- Do not place feature-specific items in Shared

## Services Architecture

- **Each slice can have its own Services folder** for feature-specific services
- **Shared/Services** contains services used across multiple features

**Service implementation rules:**
- **No external dependencies** (pure code helpers, calculations, etc.) → Implement directly in `VanaCosmin.Family.Application`
- **Has external dependencies** (file system, HTTP, email, etc.) → Interface in `VanaCosmin.Family.Application/Shared/Services/Interfaces`, implementation in `VanaCosmin.Family.Infrastructure/Services`

```csharp
// Pure helper service - implemented directly in Application
// VanaCosmin.Family.Application/Product/Services/ProductPricingService.cs
public class ProductPricingService
{
    public decimal CalculateDiscount(decimal price, int quantity) => ...
}

// Service with external dependency - interface in Application
// VanaCosmin.Family.Application/Shared/Services/Interfaces/IEmailService.cs
public interface IEmailService
{
    Task SendAsync(string to, string subject, string body);
}

// Implementation in Infrastructure
// VanaCosmin.Family.Infrastructure/Services/EmailService.cs
[MapServiceDependency(nameof(EmailService))]
public class EmailService : IEmailService
{
    public async Task SendAsync(string to, string subject, string body) => ...
}
```

## Cross-cutting services

Reuse these instead of writing new ones:

| Service | Where | Use |
|---|---|---|
| `IEmailService` | `Application/Shared/Services/Interfaces` | **An email service already exists (Brevo SMTP; see the root README, "Email"). Don't build another.** `emailService.Enqueue(EmailTemplates.X(...))` inside a command handler. Messages are sent by `CommandEmailDispatchBehavior` after the handler returns (after `SaveChangesAsync`); nothing is sent if the handler throws, and a handler that undoes its change without throwing calls `DiscardQueued()`; send failures are only logged. New notification types get a new method in `Application/Shared/Email/EmailTemplates.cs` (never pass raw tokens or secrets, only a one-time `link`). One-time links: `EmailConfirmationService` is the example. Tests: substitute `IEmailService`, or use `ApiFactory.SentEmails`. |
| `IAuditService` | `Application/Shared/Services/Interfaces` | `await auditService.LogAsync(AuditAction.X, AuditTargetType.Y, id, details)` before `SaveChangesAsync`; the entry commits with the change. Details are records implementing `IAuditDetails` (`Application/Shared/Audit`); never name a property like password/key/token/payload/ciphertext (a test enforces it). New actions are appended to `AuditAction` with explicit numbers. |
| `IMaintenanceJob` | `Application/Shared/Maintenance` | Daily background clean-up (retention, expiry, purge). Register with `services.AddScoped<IMaintenanceJob, MyJob>()`; `MaintenanceHostedService` runs every job once a day in its own scope. |
| `TimeProvider` | DI singleton | Inject it instead of `DateTime.UtcNow` so tests can use `TestTimeProvider`. |
| `IServerKeyProvider` | `Application/Shared/Services/Interfaces` | The server key, from Azure Key Vault if configured, else from the configuration. Don't use it directly: `AccountKeyProtector` (`Application/Account/Services`) encrypts and decrypts `UserKeys.EncryptedAccountKey`, and every read or write of that column goes through it (SECURITY-GUIDE.md 5.7). `RegistrationIdReservations` derives its own key from it. A new use needs its own derived key too. |
| `IRequestInfoService` | `Application/Shared/Services/Interfaces` | IP address and user agent of the current request (implemented in the API). |
| `IVaultAccessService` | `Application/Vaults/Services` | **Authorize every vault/item request through it** (SECURITY-GUIDE.md 8.1), never by querying `VaultMembers` yourself. `GetAccessible(vaultIds, userId)` returns which of several vaults the user can open now. `RequireView/Edit/Manage(vaultId, userId)` returns the active, unexpired `VaultMembership` (permission, vault type, `CurrentKeyVersion`); `null` for a non-member (handler returns `null` → controller 404) and throws `ForbiddenException` (403) for a member with too little permission. |

## Adding a New Feature

When adding a new feature (e.g., "Product"), create:

1. **Domain** (`VanaCosmin.Family.Domain`):
   - Add entity class to `Entities/Entities.cs`
   - Add any enums to `Entities/Enums.cs`

2. **Application** (`VanaCosmin.Family.Application`):
   - `Product/Commands/CreateProduct/CreateProductCommand.cs` — Command class with validator
   - `Product/Commands/CreateProduct/CreateProductCommandHandler.cs` — Handler
   - `Product/Queries/GetProduct/GetProductQuery.cs` — Query class
   - `Product/Queries/GetProduct/GetProductQueryHandler.cs` — Handler
   - `Product/Dto/ProductDto.cs` — Data transfer objects

3. **Persistence** (`VanaCosmin.Family.Persistence`):
   - Add `DbSet<Product>` to both `IApplicationDbContext` and `ApplicationDbContext`
   - Configure entity in `OnModelCreating` if needed

4. **API** (`VanaCosmin.Family.Api`):
   - `Controllers/ProductsController.cs`

## Packages

- NuGet: exact versions in `Directory.Packages.props`. A build updates the `packages.lock.json` of each project; commit it with the change. With `CI=true` a restore fails instead of updating it.
- npm: exact versions only (`save-exact` in `.npmrc`), and commit `package-lock.json`.
- Remove a package when its last use goes away. After adding or updating one, run `npm audit` (without `--omit=dev`, so build tools are checked too) or `dotnet list package --vulnerable --include-transitive`.

## File Naming Conventions

- Commands: `{Verb}{Entity}Command.cs` (e.g., `CreateProductCommand.cs`, `UpdateProductCommand.cs`)
- Queries: `Get{Entity}Query.cs`, `Get{Entities}Query.cs` (e.g., `GetProductQuery.cs`, `GetProductsQuery.cs`)
- Command Handlers: `{Verb}{Entity}CommandHandler.cs` (e.g., `CreateProductCommandHandler.cs`)
- Query Handlers: `Get{Entity}QueryHandler.cs` (e.g., `GetProductQueryHandler.cs`)
- DTOs: `{Entity}Dto.cs`
- Validators: Same file as command/query class, named `{Verb}{Entity}CommandValidator` or `Get{Entity}QueryValidator`
