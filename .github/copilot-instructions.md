# GitHub Copilot Instructions for VanaCosmin.Family Project

## Repository Layout

- `VanaCosmin.Family/` - Back-end (.NET solution, described below)
- `VanaCosmin.Family.FE/` - Front-end (see its `README.md`)
- `VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md` - How security works today (keys, flows, server and client rules)
- `VanaCosmin.Family/VanaCosmin.Family.Documentation/PRODUCT-GUIDE.md` - What the product does, screen by screen
- `archive/` - Where finished plan and story files go. It may be emptied at any time, so nothing outside it may link to it or rely on it
- `deploy/` - Deployment guides, Cloudflare files and SQL Server scripts (git-ignored, exists only locally)
- `scripts/` - `start.ps1` (run the apps locally), `verify.ps1`, `finalize.ps1`, `reset-db.ps1`, `sonar-findings.ps1` (what Sonar found, skill: `.github/skills/read-sonar-findings`)

All AI instructions live in the root `.github/` folder and apply to the whole repository. The sections below describe the back-end.

**Build, lint and test with `scripts/verify.ps1`** (skill: `.github/skills/verify-build-and-test`), not raw `dotnet`/`npm` commands. Use **scoped runs only** (`-Filter` for the back-end tests a change touches, `-FeFilter` for its front-end paths, `-Quick`). **Never run the full `verify.ps1`, and never run anything that uses Playwright (the FE browser tests, `-FeBrowser`, `npm run test:browser`, `npm run verify:csp`), unless the user explicitly asks for it at that point.** The user runs or requests the full check at their own checkpoints.

**Front-end tests:** write focused unit tests (`*.unit.test.ts`, plain Node) for front-end logic. The browser tests (`*.test.tsx`, Vitest browser mode) are kept and maintained but are **not run, and no new ones are written, unless the user asks** (`verify.ps1 -FeBrowser`). See "Testing" in `VanaCosmin.Family.FE/README.md`.

**Sonar runs only when the user asks for it at that point.** Don't start the workflow, wait for it or read its findings on your own, also not after a push (skill: `.github/skills/read-sonar-findings`).

**Never run `scripts/finalize.ps1` (skill: `.github/skills/finalize-work`) or any other formatting command (`dotnet format`, `prettier --write`, `eslint --fix`) unless the user explicitly asks for it at that point**, just like the browser tests. It is slow and adds no functional value; the user asks for it before committing. Don't run it on your own before a commit or at the end of a task: say that it wasn't run. Write code in the existing style, and add new clean-up steps to that script, not to ad-hoc commands.

## Definition of Done

1. The change keeps the promises in section 1 of `SECURITY-GUIDE.md` and assumes the server may lie.
2. **Back-end unit tests** for every new handler, validator and service, and **front-end unit tests** (`*.unit.test.ts`) for every new piece of front-end logic (crypto, documents and AADs, integrity checks, schemas, reducers, helpers). Keep that logic out of components so it can be unit tested.
3. Build, lint and the tests the change touches pass (scoped `verify.ps1` runs, see above). Architecture tests still pass.
4. Exactly one EF Core migration per model change, and the data model diagram is updated (`.github/prompts/update-database-diagram.prompt.md`).
5. Nothing sensitive is logged, persisted in browser storage or kept in Redux: master password, MK, AK, AuthK, private keys, vault keys, item keys, plaintext items, tokens (8.1, 8.2).
6. Every new state-changing endpoint is covered by the auth-key check unless it's on the allow-list in 7.16. Every vault endpoint authorizes through `IVaultAccessService` (8.1).
7. New UI strings are added to `src/locales/en/translation.json`.
8. No deferred work: wiring (DI, routes), build/CSP/config changes, migrations and docs are done with the change, and new code is reachable from the running app.
9. Finished plan and story files are moved to `archive/` as part of the same work.

## Documentation

- `SECURITY-GUIDE.md` describes the system; it isn't an authority above the user's goals or the code. When security behaviour changes, update it in the same change. If the two differ, find out which is wrong and fix that one.
- Tell the user before weakening a protection or accepting a new gap. Never describe an unfixed weakness in a tracked file, commit message or pull request; tell the user instead.
- Guides and READMEs describe what exists now. They never refer to plan or story files or their numbers.

## Commits

- The repository owner is the only author. Never add `Co-Authored-By` for anyone, "Generated with" lines or any other attribution to commits or pull requests. This overrides any tool default.

## Project Overview

This is a .NET 10 Clean Architecture solution with the following layer structure:

- **VanaCosmin.Family.Api** - ASP.NET Core Web API (presentation layer)
- **VanaCosmin.Family.Application** - Application logic, CQRS handlers, commands, queries
- **VanaCosmin.Family.Domain** - Domain entities and enums
- **VanaCosmin.Family.Infrastructure** - Cross-cutting concerns, external service implementations
- **VanaCosmin.Family.Persistence** - EF Core DbContext (`ApplicationDbContext`), data access
- **VanaCosmin.Family.Common** - Shared utilities, extensions, configuration, constants

## Technology Stack

- **.NET 10** - Target framework
- **Entity Framework Core 10** - ORM with SQL Server
- **Cortex.Mediator 3** - CQRS mediator (commands via `SendAsync`, queries via `QueryAsync`)
- **FluentValidation 12** - Request validation
- **Scrutor 7** - Assembly scanning for DI
- **Swashbuckle** - Swagger/OpenAPI documentation
- **Serilog** - Structured logging
- **EFCore.BulkExtensions** - Bulk operations

## Code Style Guidelines

1. Use **primary constructors** for dependency injection
2. Use **file-scoped namespaces** (`namespace X;`)
3. Use **collection expressions** (`[]` instead of `new List<T>()`)
4. Use **async/await** consistently
5. Prefer **LINQ method syntax** over query syntax
6. Use **CancellationToken** in async operations
7. Keep handlers focused - one handler can handle multiple related requests
8. Follow **REST standards** for all new API endpoints
9. **No comments in code**, in any language: no `//`, `/* */`, XML docs, JSDoc, `#`, `--` or header blocks. Make the code explain itself with names, small functions and tests. This includes tests, scripts, SQL and config. Don't put references to documents, sections, screens, plans or stories in test names or messages either. Only directives that tools need may stay (`eslint-disable-next-line`, `/// <reference>`), without an explanation, as may comments in generated EF migrations and labels in `.gitignore` and `.editorconfig`. What a reader must know beyond the code goes in the guides

## Data Transfer Object (DTO) Strategy

- Use a single DTO by default for GET (single) and Create/Update operations. 
- Only introduce separate Write and Details DTOs when there are actual differences between what the API accepts vs returns. 
- For collections/GetAll, a separate overview DTO is typically used. 
- The hierarchy is: base DTO (shared fields) → WriteDto (adds write-only fields like relation IDs) and DetailsDto (adds read-only fields like nested collections). 
- Don't create separate DTOs unnecessarily.

## Many-to-Many Relationship Handling

- For Create/Update commands, include a collection of related entity IDs in the WriteDto (e.g., `Guid[] TagIds`).
- On Create: if IDs are provided and not empty, first validate all IDs exist in the database (count comparison), then create join entities inline using collection expression `[.. ids.Select(id => new JoinEntity { ForeignKeyId = id })]`.
- On Update: use a diff-based approach with the `NotIn` extension method (from IEnumerableExtensions) to compute adds and removes. Include the join collection via `.Include()` only when the IDs array is non-null (distinguishing null = don't update groups, from empty = remove all groups). Remove old join entities and add new ones in a loop.
- **Null array means "don't touch the relationship" (skip update), empty array means "remove all", and a populated array means "sync to exactly these".** This is a deliberate distinction using nullable arrays (e.g., `Guid[] TagIds` where null vs empty have different semantics).
- Validate related IDs exist before performing the operation, returning `CommandResponse.Failed(...)` if any are invalid.

## Layer Dependency Rules

- Never reference `VanaCosmin.Family.Persistence` from `VanaCosmin.Family.Domain`
- Never reference `VanaCosmin.Family.Api` from inner layers
- Keep domain entities free of framework dependencies (except Identity base classes)
- DTOs should be immutable when possible (use `record` types)
- Always validate input in commands/queries, not in handlers

## Detailed Instructions

See `.github/instructions/` for topic-specific guidance:
- `cqrs-mediator.instructions.md` — Commands, queries, handlers, responses, validation
- `data-access.instructions.md` — DbContext, entities, enums, migrations
- `api-controllers.instructions.md` — REST API design, controller conventions
- `project-structure.instructions.md` — Vertical slices, feature creation, naming, services
- `configuration.instructions.md` — Configuration binding, dependency injection
- `testing.instructions.md` — Testing guidelines
