using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration;

[TestClass]
public class SqliteDbContextFactoryTests
{
    [TestMethod]
    public async Task Creates_the_schema_with_seed_data_and_shares_the_database_between_contexts()
    {
        using var factory = new SqliteDbContextFactory();

        await using (var first = factory.CreateContext())
        {
            var roles = await first.Roles.Select(r => r.Name).ToListAsync();
            CollectionAssert.Contains(roles, Roles.User);
        }

        await using (var second = factory.CreateContext())
        {
            second.Users.Add(new() { Id = Guid.NewGuid(), UserName = "ana@example.com", Email = "ana@example.com" });
            await second.SaveChangesAsync();
        }

        await using var third = factory.CreateContext();
        Assert.AreEqual(1, await third.Users.CountAsync());
    }

    [TestMethod]
    public async Task Enforces_unique_indexes()
    {
        using var factory = new SqliteDbContextFactory();
        await using var context = factory.CreateContext();

        context.Users.Add(new() { Id = Guid.NewGuid(), UserName = "a", NormalizedUserName = "A" });
        context.Users.Add(new() { Id = Guid.NewGuid(), UserName = "a", NormalizedUserName = "A" });

        await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync());
    }
}