---
applyTo: "**/*{Command,Query,Handler,Behavior,BaseCommand,BaseQuery,CommandResponse}*.cs"
---

# CQRS & Mediator Patterns

This project uses **Cortex.Mediator** for Command Query Responsibility Segregation (CQRS). Commands and queries are separate concepts with distinct base classes, handler interfaces, and pipeline behaviors.

## Creating Commands

Commands inherit from `BaseCommand<TResponse>`:

```csharp
using VanaCosmin.Family.Application.Mediator.CQRS;

// Command that returns data:
public class CreateProductCommand : BaseCommand<CommandResponse<ProductDto>>
{
    public ProductDto ProductDto { get; set; }
}

// Command that does not return data:
public class UpdateProductCommand : BaseCommand<CommandResponse>
{
    public Guid Id { get; set; }
    public ProductDto ProductDto { get; set; }
}
```

## Creating Queries

Queries inherit from `BaseQuery<TResponse>`:

```csharp
using VanaCosmin.Family.Application.Mediator.CQRS;

public class GetProductQuery : BaseQuery<ProductDto>
{
    public Guid Id { get; set; }
}
```

## Creating Handlers

Command handlers implement `ICommandHandler<TCommand, TResponse>` and query handlers implement `IQueryHandler<TQuery, TResponse>`. Each handler lives in the **same subfolder** as its command or query.

### Command Handler

```csharp
using Cortex.Mediator.Commands;

public class CreateProductCommandHandler(IApplicationDbContext applicationDbContext)
    : ICommandHandler<CreateProductCommand, CommandResponse<ProductDto>>
{
    public async Task<CommandResponse<ProductDto>> Handle(CreateProductCommand request, CancellationToken cancellationToken)
    {
        // Implementation
        return CommandResponse<ProductDto>.Ok(dto);
    }
}
```

### Query Handler

```csharp
using Cortex.Mediator.Queries;

public class GetProductQueryHandler(IApplicationDbContext applicationDbContext)
    : IQueryHandler<GetProductQuery, ProductDto>
{
    public async Task<ProductDto> Handle(GetProductQuery request, CancellationToken cancellationToken)
    {
        // Implementation
        return dto;
    }
}
```

## Response Types

- Use `CommandResponse` for commands that don't return data
- Use `CommandResponse<T>` for commands that return data
- Use DTOs directly for queries

```csharp
// Success
return CommandResponse.Ok();
return CommandResponse<MyDto>.Ok(result);

// Failure
return CommandResponse.Failed("Error message");
return CommandResponse.Failed(new[] { "Error 1", "Error 2" });
```

Note: `CommandResponse.Errors` is of type `IDictionary<string, string[]>`, keyed by property name (empty string for general errors).

## Validation with FluentValidation

Every command/query should have a corresponding validator in the **same file** as the command/query class:

```csharp
public class CreateUserCommand : BaseCommand<CommandResponse>
{
    public string Email { get; set; }
    public string Name { get; set; }
}

public class CreateUserCommandValidator : AbstractValidator<CreateUserCommand>
{
    public CreateUserCommandValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
    }
}
```

Validation is automatically applied via separate pipeline behaviors:
- `CommandValidationBehavior` for commands
- `QueryValidationBehavior` for queries

## Auth key (SECURITY-GUIDE.md 7.16)

Every command requires proof of the master password: `BaseCommand<T>` implements `IRequiresAuthKey`, and `CommandAuthKeyBehavior` (registered after `CommandCurrentUserBehavior`, before validation) checks the `X-Auth-Key` header against `UserKeys.AccountKeyAuthHash` for **every command by default**. Missing or wrong key → `AuthKeyException` → 403 with error key `AuthKey`, an `AuthKeyFailed` audit row and (at most once per hour) an email. Don't check it in handlers.

A command that must work without the master password carries `[AuthKeyExempt]` (`Mediator/CQRS/AuthKeyExemptAttribute.cs`; the allow-list is in SECURITY-GUIDE.md 7.16). The allow-list is pinned by `AuthKeyCoverageTests`: adding an exemption is a security decision, so it needs a change to SECURITY-GUIDE.md 7.16 and that test. Queries (`GET`) never need the key. Every command must derive from `BaseCommand<T>`.

## Email limits

A command whose handler can send email carries `[SendsEmail(EmailKind.X)]` (`Notification`, `Invitation` or `EmailChange`). `CommandEmailLimitBehavior` (after validation) limits it per user and hour and answers 429. The counters are in the `EmailCounters` table (`EmailLimiter`). `SendsEmailCoverageTests` fails without it. Commands without a signed-in user are limited per IP and email instead and listed in that test.

## Accessing Current User

The current user is automatically set on `BaseCommand`/`BaseQuery` via `CommandCurrentUserBehavior`/`QueryCurrentUserBehavior`:

```csharp
public async Task<CommandResponse> Handle(CreateProduct request, CancellationToken cancellationToken)
{
    var currentUser = request.User; // ICurrentUser (Id, Name, Principal)
    // Use current user...
}
```
