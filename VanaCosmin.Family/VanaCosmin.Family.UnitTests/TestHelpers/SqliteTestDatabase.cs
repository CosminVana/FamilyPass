using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using System.Security.Cryptography;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class SqliteTestDatabase
{
    public static DbContextOptionsBuilder<TContext> UseSqliteForTests<TContext>(this DbContextOptionsBuilder<TContext> builder, SqliteConnection connection)
        where TContext : DbContext
    {
        ((DbContextOptionsBuilder)builder).UseSqliteForTests(connection);
        return builder;
    }

    public static DbContextOptionsBuilder UseSqliteForTests(this DbContextOptionsBuilder builder, SqliteConnection connection) =>
        builder.UseSqlite(connection)
            .ReplaceService<IModelCustomizer, RowVersionModelCustomizer>()
            .AddInterceptors(RowVersionInterceptor.Instance);

    private static bool IsRowVersion(IReadOnlyProperty property) =>
        property.Name == "RowVersion" && property.ClrType == typeof(byte[]) && property.IsConcurrencyToken;

    private sealed class RowVersionModelCustomizer(ModelCustomizerDependencies dependencies) : RelationalModelCustomizer(dependencies)
    {
        public override void Customize(ModelBuilder modelBuilder, DbContext context)
        {
            base.Customize(modelBuilder, context);
            foreach (var property in modelBuilder.Model.GetEntityTypes().SelectMany(e => e.GetProperties()).Where(IsRowVersion))
                property.ValueGenerated = ValueGenerated.Never;
        }
    }

    private sealed class RowVersionInterceptor : SaveChangesInterceptor
    {
        public static readonly RowVersionInterceptor Instance = new();

        public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
        {
            Stamp(eventData.Context);
            return result;
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            Stamp(eventData.Context);
            return ValueTask.FromResult(result);
        }

        private static void Stamp(DbContext? context)
        {
            if (context is null)
                return;
            context.ChangeTracker.DetectChanges();
            foreach (var entry in context.ChangeTracker.Entries().Where(e => e.State is EntityState.Added or EntityState.Modified))
            {
                foreach (var property in entry.Properties.Where(p => IsRowVersion(p.Metadata)))
                    property.CurrentValue = RandomNumberGenerator.GetBytes(8);
            }
        }
    }
}