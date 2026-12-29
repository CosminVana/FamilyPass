using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Maintenance;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class UnconfirmedAccountCleanupJobTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();

    public UnconfirmedAccountCleanupJobTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private UnconfirmedAccountRemover Remover() => new(_userManager, _context);

    private UnconfirmedAccountCleanupJob Job() => new(_userManager, _context, Remover(), _time);

    private async Task<Guid> SeedAsync(string email, bool confirmed)
    {
        await using var context = _factory.CreateContext();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            Email = email,
            UserName = email,
            NormalizedEmail = email.ToUpperInvariant(),
            NormalizedUserName = email.ToUpperInvariant(),
            EmailConfirmed = confirmed,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
        };
        var vault = new Vault
        {
            Id = Guid.NewGuid(),
            Type = VaultType.Personal,
            OwnerUserId = user.Id,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            Members = [new VaultMember { UserId = user.Id, InvitedByUserId = user.Id, Permission = VaultPermission.Manage }],
        };
        context.Users.Add(user);
        context.Vaults.Add(vault);
        context.AuditLogs.Add(new AuditLog
        {
            Id = Guid.NewGuid(),
            ActorUserId = user.Id,
            Action = AuditAction.UserRegistered,
            TargetType = AuditTargetType.User,
            TargetId = user.Id,
            Timestamp = _time.GetUtcNow().UtcDateTime,
            IpAddress = "10.0.0.1",
            UserAgent = "Firefox",
        });
        await context.SaveChangesAsync();
        return user.Id;
    }

    [TestMethod]
    public async Task Only_unconfirmed_accounts_older_than_the_retention_are_removed()
    {
        var confirmed = await SeedAsync("confirmed@example.com", confirmed: true);
        var old = await SeedAsync("old@example.com", confirmed: false);
        _time.Advance(TimeSpan.FromDays(UnconfirmedAccountCleanupJob.RetentionDays));
        var recent = await SeedAsync("recent@example.com", confirmed: false);

        Assert.AreEqual(0, await Job().PurgeAsync(CancellationToken.None));
        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.AreEqual(1, await Job().PurgeAsync(CancellationToken.None));

        await using var fresh = _factory.CreateContext();
        Guid[] left = [confirmed, recent];
        CollectionAssert.AreEquivalent(left, await fresh.Users.Select(u => u.Id).ToArrayAsync());
        CollectionAssert.AreEquivalent(left, await fresh.Vaults.Select(v => v.OwnerUserId!.Value).ToArrayAsync());
        CollectionAssert.AreEquivalent(left, await fresh.VaultMembers.Select(m => m.UserId).ToArrayAsync());
        Assert.IsNull((await fresh.AuditLogs.SingleAsync(a => a.ActorUserId == old)).IpAddress);
        Assert.IsNull((await fresh.AuditLogs.SingleAsync(a => a.ActorUserId == old)).UserAgent);
        Assert.AreEqual("10.0.0.1", (await fresh.AuditLogs.SingleAsync(a => a.ActorUserId == recent)).IpAddress);
    }

    [TestMethod]
    public async Task An_unconfirmed_account_that_was_invited_to_a_vault_is_removed()
    {
        var owner = await SeedAsync("owner@example.com", confirmed: true);
        var invited = await SeedAsync("invited@example.com", confirmed: false);
        var vaultId = Guid.NewGuid();
        _context.Vaults.Add(new Vault
        {
            Id = vaultId,
            Type = VaultType.Shared,
            OwnerUserId = owner,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            Members =
            [
                new VaultMember { UserId = owner, InvitedByUserId = owner },
                new VaultMember { UserId = invited, InvitedByUserId = owner, Status = VaultMemberStatus.Invited },
            ],
        });
        await _context.SaveChangesAsync();
        _time.Advance(TimeSpan.FromDays(UnconfirmedAccountCleanupJob.RetentionDays + 1));

        Assert.AreEqual(1, await Job().PurgeAsync(CancellationToken.None));

        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(owner, (await fresh.VaultMembers.SingleAsync(m => m.VaultId == vaultId)).UserId);
    }

    [TestMethod]
    public async Task An_account_confirmed_in_the_meantime_is_kept_when_the_caller_rolls_back()
    {
        var userId = await SeedAsync("ana@example.com", confirmed: true);

        await using (var transaction = await _context.Database.BeginTransactionAsync())
        {
            Assert.IsFalse(await Remover().RemoveWithinTransactionAsync(userId, CancellationToken.None));
            await transaction.RollbackAsync();
        }

        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(1, await fresh.Users.CountAsync());
        Assert.AreEqual(1, await fresh.Vaults.CountAsync());
        Assert.AreEqual(1, await fresh.VaultMembers.CountAsync());
    }
}