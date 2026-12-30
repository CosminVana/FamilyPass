---
applyTo: "**/*{Test,Tests,Spec}*.cs"
---

# Testing Guidelines

## Test projects

| Project | Purpose |
|---|---|
| `VanaCosmin.Family.UnitTests` | Unit tests for handlers, validators, services, middleware and helpers (MSTest v4 + NSubstitute + MockQueryable). `Integration/` holds tests that need a real relational database (SQLite) or the HTTP pipeline. |
| `VanaCosmin.Family.ArchitectureTests` | Layer dependency rules (ArchUnitNET). |

Run everything from `VanaCosmin.Family/` with `dotnet test`. Every change adds tests for each new handler, validator and service (Definition of Done in `.github/copilot-instructions.md`).

### Folder conventions

- Mirror the source folder structure of the class under test, without the layer prefix: `Authentication/Commands/UserLogin/UserLoginCommandHandlerTests.cs` tests `VanaCosmin.Family.Application/Authentication/Commands/UserLogin/UserLoginCommandHandler.cs`.
- One test class per class under test, named `{ClassUnderTest}Tests`. Test names describe the behaviour (`Wrong_password_is_rejected`).
- `TestHelpers/` contains shared helpers. Don't create per-feature copies of them.
- `Integration/` contains tests that use `SqliteDbContextFactory` or `WebApplicationFactory`.

### Shared helpers (`TestHelpers/`)

| Helper | Use |
|---|---|
| `DbContextMockBuilder` | Substitute `IApplicationDbContext` with async-queryable `DbSet`s: `var db = new DbContextMockBuilder().With(c => c.AuditLogs, logs).Build();`. `builder.Set<T>()` returns the mocked set for `Received()` assertions. A generic `DbContextMockBuilder<TContext>` exists for other interfaces. |
| `SqliteDbContextFactory` | In-memory SQLite `ApplicationDbContext` with the full model schema (`EnsureCreated`; the SQL Server migrations aren't SQLite-compatible). Every `CreateContext()` shares one database for the factory's lifetime. Dispose the factory at the end of the test. |
| `TestCurrentUser` | `ICurrentUser` implementation: `TestCurrentUser.Create(userId)`. Set it on a command with `command.SetExecutingUser(user)`. |
| `CryptoBlobFactory` | Random byte arrays in the SECURITY-GUIDE.md 5.2 format (`0x01` + 24-byte nonce + ciphertext + 16-byte tag), e.g. `CryptoBlobFactory.WrappedKey()` (73 bytes), for validator tests. |
| `RacingContext` | An `ApplicationDbContext` (over `SqliteDbContextFactory.Options`) that runs an action right before its first save, to test races: another request inserting the same ID, a concurrent edit or move. |
| `VaultSeeding` | `context.AddUser(email, emailConfirmed = true)`, `context.AddUserKeys(userId)` (random public keys), `context.AddVault(owner, members…)` and `context.AddFolder(vaultId, parentId?)` seed users, their keys, vaults with memberships and folders into a (SQLite) context for vault and item tests. |
| `UserManagerFactory` | A real `UserManager<ApplicationUser>` over a (SQLite) `ApplicationDbContext`, with the production `IdentityPolicy` and the Argon2id hasher at the minimum cost (fast). |
| `TestTimeProvider` | Controllable `TimeProvider` (`Advance(...)`); inject it wherever production code takes `TimeProvider`. |
| `TestConfigs` | Valid configuration objects with throw-away secrets (e.g. `TestConfigs.Jwt()`). |
| `TestServerKey` | `Provider` (the `IServerKeyProvider` with the test key), `Protector` (an `AccountKeyProtector` with the test key that `ApiFactory` also uses), and `Protect`/`Unprotect` to seed or compare `UserKeys.EncryptedAccountKey`. |
| `EmailLimiterFactory` | An `EmailLimiter` with its counters in a `SqliteDbContextFactory` database. |
| `StubHttpMessageHandler` | Canned `HttpClient` responses/exceptions and recorded requests, for services calling external APIs. |
| `ApiFactory` | `WebApplicationFactory<Program>` hosting the real API in memory: environment `Testing`, in-memory SQLite, no SQL log sink, no background jobs. `CreateHttpsClient()`, `WithSetting(key, value)` (before the first request), and `Logs` (a `CollectingLogSink` with every log event). Use it for middleware, filters, rate limiting, headers, cookies and anything that needs the HTTP pipeline. |
| `TestEndpointsController` | Test-only endpoints added to `ApiFactory` (e.g. one that throws, and `POST /test-endpoints/change`, a state-changing endpoint behind the auth-key check, plus an exempt one). Add more here instead of adding test code to the API. `ApiFactory.SentEmailCount`/`PickupDirectory` show the emails the API sent. |

Each MSTest test method gets a new class instance, so an `ApiFactory` field means one in-memory API per test; dispose it in `Dispose()`. Rate-limit partitions are per factory, so tests don't interfere.

Use the SQLite option when the behaviour depends on the database: unique indexes, foreign keys, transactions, `ExecuteDelete/ExecuteUpdate`, or concurrency. Note that SQLite does not generate SQL Server `rowversion` values; a change that adds `rowversion` columns must make the SQLite factory handle them (e.g. a provider-specific value generator) before testing concurrency on SQLite.

## General Principles

- Mock `IApplicationDbContext` for data access in unit tests
- Use Cortex.Mediator's `IMediator` interface for integration tests
- Create validators in isolation for unit testing
- Use `CommandResponse.IsValid` to assert command results

## Unit Testing Commands & Queries

Test handlers by mocking `IApplicationDbContext` and verifying the response:

```csharp
[TestMethod]
public async Task Creates_the_product()
{
    // Arrange
    var builder = new DbContextMockBuilder().With(c => c.Products, []);
    var handler = new CreateProductCommandHandler(builder.Build());
    var command = new CreateProductCommand { ProductDto = new ProductDto { Name = "Test" } };
    command.SetExecutingUser(TestCurrentUser.Create());

    // Act
    var result = await handler.Handle(command, CancellationToken.None);

    // Assert
    Assert.IsTrue(result.IsValid);
    Assert.IsNotNull(result.Result);
    await builder.Set<Product>().Received(1).AddAsync(Arg.Any<Product>(), Arg.Any<CancellationToken>());
}
```

## Unit Testing Validators

Test validators independently:

```csharp
var validator = new CreateProductCommandValidator();
var command = new CreateProductCommand { ProductDto = new ProductDto() };

var result = await validator.ValidateAsync(command);

Assert.IsFalse(result.IsValid);
Assert.IsTrue(result.Errors.Any(e => e.PropertyName == "ProductDto.Name"));
```

## Integration Testing

Use `IMediator` to send commands/queries through the full pipeline (including validation behaviors):

```csharp
var response = await mediator.SendAsync(new CreateProductCommand { ProductDto = dto });
Assert.IsTrue(response.IsValid);
```

## Architecture Testing

Architecture tests enforce layer dependency rules using [ArchUnitNET](https://github.com/tng/archunitnet). They run on compiled assemblies to catch violations before they reach production.

### Structure

- **`BaseTest`** — abstract base class in the `VanaCosmin.Family.ArchitectureTests` project. Resolves one `System.Reflection.Assembly` per layer by referencing a known type from each assembly, then loads all assemblies into a single `Architecture` instance via `ArchLoader`. This architecture object is shared across all tests to avoid re-parsing.
- **`LayerTests`** — derives from `BaseTest`, defines `IObjectProvider<IType>` selectors for each layer using `Types().That().ResideInAssembly(...).As(...)`, and contains one test method per forbidden dependency pair.

### Dependency Rules

| Layer | May depend on | Must NOT depend on |
|-------|--------------|-------------------|
| **Domain** | *(none)* | Application, Common, Infrastructure, Persistence, API |
| **Common** | *(none)* | Application, Infrastructure, Persistence, API |
| **Application** | Domain, Common | Infrastructure, Persistence, API |
| **Infrastructure** | Application, Common, Persistence | Domain, API |
| **Persistence** | Application, Domain, Common | Infrastructure, API |
| **API** | Application, Domain, Common, Infrastructure, Persistence | *(none)* |

### Pattern

Each test follows a single-line rule definition using the fluent API:

```csharp
[TestMethod]
public void LayerName_ShouldNotDependOn_ForbiddenLayer()
{
    Types().That().Are(SourceLayer).Should().NotDependOnAny(TargetLayer)
        .Check(Architecture);
}
```

- `Types().That().Are(...)` — selects the source layer
- `.Should().NotDependOnAny(...)` — defines the forbidden dependency
- `.Check(Architecture)` — validates against the loaded architecture (provided by the MSTestV4 extension)

### Guidelines

- One test per forbidden dependency pair — keep tests focused and failure messages clear
- Name tests as `{Layer}Layer_ShouldNotDependOn_{ForbiddenLayer}Layer`
- Add a new `IObjectProvider<IType>` field in `LayerTests` for each new layer
- Add a new `Assembly` field in `BaseTest` referencing a known type from the layer's assembly
- If a layer gains new allowed dependencies, update the table above and add a `Should().DependOnAny(...)` test
