# Update Database Diagram

Update the database documentation files to reflect the current state of the data model.
This is a two-step process: first update the DBML file, then regenerate the Markdown documentation from it.

## Step 1 — Update DataModel.dbml

Read the following source files to understand the current data model:

- [ApplicationDbContext.cs](../../VanaCosmin.Family/VanaCosmin.Family.Persistence/ApplicationDbContext.cs) — EF Core configuration (keys, max lengths, relationships)
- [Entities.cs](../../VanaCosmin.Family/VanaCosmin.Family.Domain/Entities/Entities.cs) — Domain entity classes
- [Enums.cs](../../VanaCosmin.Family/VanaCosmin.Family.Domain/Entities/Enums.cs) — Domain enumerations

Then **rewrite** [DataModel.dbml](../../VanaCosmin.Family/VanaCosmin.Family.Documentation/Diagrams/DataModel.dbml) so it accurately reflects:

- Every `DbSet<T>` in `ApplicationDbContext` becomes a `Table`
- Column names, SQL types, and nullability come from the entity properties and the Fluent API configuration (`.HasMaxLength()`, `.IsRequired()`, etc.)
- Use these type mappings:
  - `Guid` → `uniqueidentifier`
  - `string` with `.HasMaxLength(n)` → `nvarchar(n)`
  - `string` without max length → `nvarchar(max)`
  - `int` → `int`
  - `DateTime` → `datetime2`
  - `bool` → `bit`
  - `decimal` → `decimal`
  - Enum properties → `int` with a `note` listing all values (e.g., `note: '0 = NotSet | 1 = Active | 2 = Inactive'`)
- Nullable C# properties (`T?`) get `[null]`; non-nullable get `[not null]`
- Primary keys configured with `.HasKey()` get the `[pk]` attribute
- Composite keys use an `indexes` block instead of inline `[pk]`
- Navigation properties and `.HasMany()` / `.HasOne()` / `.HasForeignKey()` produce `Ref:` lines using `>` for many-to-one
- Do **not** include navigation properties as columns
- Keep tables ordered alphabetically, then `Ref:` lines at the bottom

## Step 2 — Update DataModel.md

After updating the DBML file, **rewrite** [DataModel.md](../../VanaCosmin.Family/VanaCosmin.Family.Documentation/Diagrams/DataModel.md) so it stays in sync.

The Markdown file must contain the following sections in order:

1. **`# Data Model`**
2. **`## Entity Relationship Diagram`** — A Mermaid `erDiagram` code block that mirrors the DBML tables and relationships. Rules:
   - Each table becomes an entity block with columns typed and annotated with Mermaid key lists (`PK`, `FK`, or `PK, FK` for a column that is both; never `PK_FK`, which Mermaid can't parse)
   - Each `Ref:` becomes a relationship line using `||--o{` (one-to-many) or `||--||` (one-to-one)
3. **`## Tables`** — One `### TableName` subsection per table containing:
   - A short one-line description of the table's purpose
   - A Markdown table with columns: `Column`, `Type`, `Nullable`, `Notes`
   - Bold the column name for primary key columns
   - Include FK references, enum value descriptions, and composite key info in the Notes column
4. **`## Relationships`** — A single summary Markdown table with columns: `From`, `To`, `Type`, `FK Column`
5. A closing tip that links to `DataModel.dbml` for interactive viewing

Preserve the exact structure and style already present in the current `DataModel.md`; only change the data to match the updated DBML.
