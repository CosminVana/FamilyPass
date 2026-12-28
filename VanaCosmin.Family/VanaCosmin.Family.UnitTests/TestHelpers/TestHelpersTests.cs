using Microsoft.EntityFrameworkCore;
using NSubstitute;
using System.Security.Claims;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

[TestClass]
public class TestHelpersTests
{
    public sealed class Sample
    {
        public int Id { get; set; }
    }

    public interface ISampleContext
    {
        DbSet<Sample> Samples { get; }
    }

    [TestMethod]
    public async Task DbContextMockBuilder_exposes_async_queryable_sets()
    {
        var builder = new DbContextMockBuilder<ISampleContext>().With(c => c.Samples, [new Sample { Id = 1 }, new Sample { Id = 2 }]);
        var context = builder.Build();

        var found = await context.Samples.FirstOrDefaultAsync(s => s.Id == 2);
        await context.Samples.AddAsync(new Sample { Id = 3 });

        Assert.AreEqual(2, found?.Id);
        Assert.AreEqual(2, await context.Samples.CountAsync());
        await builder.Set<Sample>().Received(1).AddAsync(Arg.Is<Sample>(s => s.Id == 3), Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public void TestCurrentUser_has_id_and_name_claims()
    {
        var id = Guid.NewGuid();

        var user = TestCurrentUser.Create(id, "ana@example.com", new Claim("custom", "1"));

        Assert.AreEqual(id.ToString(), user.Id);
        Assert.AreEqual(id, user.UserId);
        Assert.IsTrue(user.Principal.Identity?.IsAuthenticated);
        Assert.AreEqual(id.ToString(), user.Principal.FindFirstValue(ClaimTypes.NameIdentifier));
        Assert.AreEqual("ana@example.com", user.Principal.FindFirstValue(ClaimTypes.Name));
        Assert.AreEqual("1", user.Principal.FindFirstValue("custom"));
    }

    [TestMethod]
    public void CryptoBlobFactory_builds_5_2_shaped_blobs()
    {
        var wrapped = CryptoBlobFactory.WrappedKey();
        var payload = CryptoBlobFactory.Create(256);
        var oldVersion = CryptoBlobFactory.OfTotalLength(100, version: 0x02);

        Assert.HasCount(73, wrapped);
        Assert.AreEqual(0x01, wrapped[0]);
        Assert.HasCount(256 + 41, payload);
        Assert.HasCount(100, oldVersion);
        Assert.AreEqual(0x02, oldVersion[0]);
    }
}