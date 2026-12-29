using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class ServerKeyCheckTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;

    public ServerKeyCheckTests()
    {
        _context = _factory.CreateContext();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static ConfigurationServerKeyProvider OtherKey()
    {
        var key = new byte[ServerKeyConfig.KeyLength];
        Array.Fill(key, (byte)9);
        return new(new ServerKeyConfig { Key = Convert.ToBase64String(key) });
    }

    private Task StartAsync(IServerKeyProvider provider)
    {
        var services = new ServiceCollection()
            .AddScoped(_ => new ServerKeyCheck(provider, _context, new AccountKeyProtector(provider), NullLogger<ServerKeyCheck>.Instance))
            .BuildServiceProvider();
        return new ServerKeyStartupCheck(services.GetRequiredService<IServiceScopeFactory>()).StartAsync(CancellationToken.None);
    }

    [TestMethod]
    public async Task An_empty_database_accepts_any_key() => await StartAsync(OtherKey());

    [TestMethod]
    public async Task The_key_of_the_database_is_accepted()
    {
        _context.AddUserKeys(_context.AddUser("ana@example.com"));

        await StartAsync(new ConfigurationServerKeyProvider(TestConfigs.ServerKey()));
    }

    [TestMethod]
    public async Task A_different_key_stops_the_start()
    {
        _context.AddUserKeys(_context.AddUser("ana@example.com"));

        var exception = await Assert.ThrowsExactlyAsync<InvalidOperationException>(() => StartAsync(OtherKey()));

        StringAssert.Contains(exception.Message, "doesn't match this database");
    }

    [TestMethod]
    public async Task A_key_that_cannot_be_loaded_stops_the_start()
    {
        var provider = Substitute.For<IServerKeyProvider>();
        provider.GetKeyAsync(Arg.Any<CancellationToken>()).ThrowsAsync(new HttpRequestException("unreachable"));

        await Assert.ThrowsExactlyAsync<HttpRequestException>(() => StartAsync(provider));
    }

    [TestMethod]
    public async Task An_unavailable_database_does_not_stop_the_start()
    {
        await _context.Database.ExecuteSqlRawAsync("DROP TABLE UserKeys");

        await StartAsync(OtherKey());
    }
}