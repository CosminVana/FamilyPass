using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class SqliteDbContextFactory : IDisposable
{
    private readonly SqliteConnection _connection;

    public SqliteDbContextFactory()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        _connection.Open();

        using var context = CreateContext();
        context.Database.EnsureCreated();
    }

    public DbContextOptions<ApplicationDbContext> Options =>
        new DbContextOptionsBuilder<ApplicationDbContext>().UseSqliteForTests(_connection).Options;

    public ApplicationDbContext CreateContext() => new(Options);

    public void Dispose() => _connection.Dispose();
}