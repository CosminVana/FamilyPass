using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class VaultEndpointsTests : IDisposable
{
    private readonly ApiFactory _factory = new ApiFactory()
        .WithSetting("RateLimitConfig:AuthPerIpPerMinute", "1000");

    public void Dispose() => _factory.Dispose();

    private sealed record Account(HttpClient Client, Guid UserId, Guid PersonalVaultId, byte[] AuthKey);

    private async Task<Account> RegisterAndSignInAsync(string email)
    {
        var client = _factory.CreateHttpsClient();
        var command = TestRegistration.Command(email: email);
        var register = await client.PostAsJsonAsync("/auth/register",
            new { email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode, await register.Content.ReadAsStringAsync());

        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = command.LoginPassword, deviceName = "Laptop" });
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return new Account(client, command.KeyBundle.UserId, command.KeyBundle.PersonalVault.Id, command.AuthKey);
    }

    private async Task<T> InDatabaseAsync<T>(Func<ApplicationDbContext, Task<T>> query)
    {
        using var scope = _factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
    }

    private Vault AddSharedVault(Account owner, params VaultSeeding.Member[] members)
    {
        using var scope = _factory.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AddVault(owner.UserId, members);
    }

    private static Task<HttpResponseMessage> SendAsync(Account account, HttpMethod method, string url, object? body = null, bool withAuthKey = true)
    {
        var request = new HttpRequestMessage(method, url);
        if (body is not null)
            request.Content = JsonContent.Create(body);
        if (withAuthKey)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(account.AuthKey));
        return account.Client.SendAsync(request);
    }

    private static object NewVault(Guid? id = null, string type = "Shared") => new
    {
        id = id ?? Guid.NewGuid(),
        type,
        encryptedMetadata = CryptoBlobFactory.Create(256),
        encryptedRoster = CryptoBlobFactory.Create(256),
        rosterVersion = 1,
        ownVaultKey = CryptoBlobFactory.WrappedKey(),
    };

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.AreEqual(expected, response.StatusCode, text);
        return text.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(text);
    }

    [TestMethod]
    public async Task Vaults_need_a_session()
    {
        var client = _factory.CreateHttpsClient();
        var id = Guid.NewGuid();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync($"/vaults/{id}")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync($"/vaults/{id}/members")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/vaults", NewVault())).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync($"/vaults/{id}/metadata", new { })).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.DeleteAsync($"/vaults/{id}")).StatusCode);
    }

    [TestMethod]
    public async Task Create_read_rename_and_delete_a_shared_vault()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var id = Guid.NewGuid();

        var create = await SendAsync(ana, HttpMethod.Post, "/vaults", NewVault(id));
        var created = await ReadAsync(create, HttpStatusCode.Created);
        Assert.AreEqual($"/vaults/{id}", create.Headers.Location?.AbsolutePath, ignoreCase: true);
        Assert.AreEqual("Shared", created.GetProperty("type").GetString());
        Assert.AreEqual(1, created.GetProperty("memberCount").GetInt32());
        Assert.AreEqual("Manage", created.GetProperty("membership").GetProperty("permission").GetString());

        var list = await ReadAsync(await ana.Client.GetAsync("/vaults"), HttpStatusCode.OK);
        CollectionAssert.AreEquivalent(new[] { ana.PersonalVaultId, id }, list.EnumerateArray().Select(v => v.GetProperty("id").GetGuid()).ToArray());

        var one = await ReadAsync(await ana.Client.GetAsync($"/vaults/{id}"), HttpStatusCode.OK);
        Assert.AreEqual(id, one.GetProperty("id").GetGuid());
        var members = await ReadAsync(await ana.Client.GetAsync($"/vaults/{id}/members"), HttpStatusCode.OK);
        Assert.AreEqual(ana.UserId, members[0].GetProperty("userId").GetGuid());
        Assert.AreEqual("ana@example.com", members[0].GetProperty("email").GetString());
        Assert.AreEqual("Active", members[0].GetProperty("status").GetString());

        var renamed = await ReadAsync(await SendAsync(ana, HttpMethod.Put, $"/vaults/{id}/metadata", new
        {
            encryptedMetadata = CryptoBlobFactory.Create(512),
            keyVersion = 1,
            rowVersion = one.GetProperty("rowVersion").GetString(),
        }), HttpStatusCode.OK);
        Assert.AreNotEqual(one.GetProperty("rowVersion").GetString(), renamed.GetProperty("rowVersion").GetString());

        var stale = await ReadAsync(await SendAsync(ana, HttpMethod.Put, $"/vaults/{id}/metadata", new
        {
            encryptedMetadata = CryptoBlobFactory.Create(256),
            keyVersion = 1,
            rowVersion = one.GetProperty("rowVersion").GetString(),
        }), HttpStatusCode.Conflict);
        Assert.AreEqual(renamed.GetProperty("rowVersion").GetString(), stale.GetProperty("result").GetProperty("rowVersion").GetString());

        await ReadAsync(await SendAsync(ana, HttpMethod.Delete, $"/vaults/{id}"), HttpStatusCode.NoContent);
        await ReadAsync(await ana.Client.GetAsync($"/vaults/{id}"), HttpStatusCode.NotFound);
        Assert.AreEqual(1, await InDatabaseAsync(c => c.AuditLogs.CountAsync(a => a.Action == AuditAction.VaultCreated)));
        Assert.AreEqual(1, await InDatabaseAsync(c => c.AuditLogs.CountAsync(a => a.Action == AuditAction.VaultDeleted)));
    }

    [TestMethod]
    public async Task Changes_need_the_auth_key()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var vault = AddSharedVault(ana);

        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync(ana, HttpMethod.Post, "/vaults", NewVault(), withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync(ana, HttpMethod.Put, $"/vaults/{vault.Id}/metadata", new
        {
            encryptedMetadata = CryptoBlobFactory.Create(256),
            keyVersion = 1,
            rowVersion = Convert.ToBase64String(new byte[8]),
        }, withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await SendAsync(ana, HttpMethod.Delete, $"/vaults/{vault.Id}", withAuthKey: false)).StatusCode);

        Assert.AreEqual(2, await InDatabaseAsync(c => c.Vaults.CountAsync()));
    }

    [TestMethod]
    public async Task Personal_and_family_vaults_are_not_created_here()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");

        var personal = await ReadAsync(await SendAsync(ana, HttpMethod.Post, "/vaults", NewVault(type: "Personal")), HttpStatusCode.BadRequest);
        await ReadAsync(await SendAsync(ana, HttpMethod.Post, "/vaults", NewVault(type: "Family")), HttpStatusCode.BadRequest);

        Assert.IsTrue(personal.GetProperty("errors").TryGetProperty("Vault.Type", out _));
        Assert.AreEqual(1, await InDatabaseAsync(c => c.Vaults.CountAsync()));
    }

    [TestMethod]
    public async Task An_existing_vault_id_is_a_conflict()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");

        await ReadAsync(await SendAsync(ana, HttpMethod.Post, "/vaults", NewVault(ana.PersonalVaultId)), HttpStatusCode.Conflict);
    }

    [TestMethod]
    public async Task Members_without_manage_cannot_rename_or_delete_and_strangers_see_nothing()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var bob = await RegisterAndSignInAsync("bob@example.com");
        var eve = await RegisterAndSignInAsync("eve@example.com");
        var vault = AddSharedVault(ana, new VaultSeeding.Member(bob.UserId, VaultPermission.Edit));
        var rowVersion = Convert.ToBase64String(await InDatabaseAsync(c => c.Vaults.Where(v => v.Id == vault.Id).Select(v => v.RowVersion).SingleAsync()));
        var rename = new { encryptedMetadata = CryptoBlobFactory.Create(256), keyVersion = 1, rowVersion };

        await ReadAsync(await bob.Client.GetAsync($"/vaults/{vault.Id}"), HttpStatusCode.OK);
        await ReadAsync(await SendAsync(bob, HttpMethod.Put, $"/vaults/{vault.Id}/metadata", rename), HttpStatusCode.Forbidden);
        await ReadAsync(await SendAsync(bob, HttpMethod.Delete, $"/vaults/{vault.Id}"), HttpStatusCode.Forbidden);

        await ReadAsync(await eve.Client.GetAsync($"/vaults/{vault.Id}"), HttpStatusCode.NotFound);
        await ReadAsync(await eve.Client.GetAsync($"/vaults/{vault.Id}/members"), HttpStatusCode.NotFound);
        await ReadAsync(await SendAsync(eve, HttpMethod.Put, $"/vaults/{vault.Id}/metadata", rename), HttpStatusCode.NotFound);
        await ReadAsync(await SendAsync(eve, HttpMethod.Delete, $"/vaults/{vault.Id}"), HttpStatusCode.NotFound);

        Assert.IsTrue(await InDatabaseAsync(c => c.Vaults.AnyAsync(v => v.Id == vault.Id)));
    }

    [TestMethod]
    public async Task The_owner_hands_the_vault_over_when_leaving_and_then_nothing_holds_their_account_back()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var ben = await RegisterAndSignInAsync("ben@example.com");
        var vault = AddSharedVault(ana, new VaultSeeding.Member(ben.UserId, VaultPermission.Manage));
        var before = await ReadAsync(await ana.Client.GetAsync($"/vaults/{vault.Id}"), HttpStatusCode.OK);
        var metadata = CryptoBlobFactory.Create(256);
        object HandOver(string rowVersion) => new { newOwnerUserId = ben.UserId, encryptedMetadata = metadata, keyVersion = 1, rowVersion };
        var url = $"/vaults/{vault.Id}/members/me";

        await ReadAsync(await SendAsync(ben, HttpMethod.Delete, $"/vaults/{vault.Id}/members/{ana.UserId}"), HttpStatusCode.BadRequest);
        await ReadAsync(await SendAsync(ana, HttpMethod.Delete, url), HttpStatusCode.BadRequest);
        await ReadAsync(await SendAsync(ana, HttpMethod.Delete, url, HandOver(Convert.ToBase64String(new byte[8]))), HttpStatusCode.Conflict);
        await ReadAsync(await SendAsync(ana, HttpMethod.Delete, url, HandOver(before.GetProperty("rowVersion").GetString()!)), HttpStatusCode.NoContent);

        await ReadAsync(await ana.Client.GetAsync($"/vaults/{vault.Id}"), HttpStatusCode.NotFound);
        var after = await ReadAsync(await ben.Client.GetAsync($"/vaults/{vault.Id}"), HttpStatusCode.OK);
        Assert.AreEqual(ben.UserId, after.GetProperty("ownerUserId").GetGuid());
        CollectionAssert.AreEqual(metadata, after.GetProperty("encryptedMetadata").GetBytesFromBase64());
        var blockers = await InDatabaseAsync(context =>
            AccountDeletionBlockers.LoadAsync(context, ana.UserId, DateTime.UtcNow, CancellationToken.None));
        Assert.DoesNotContain(vault.Id, blockers.OwnedVaultIds);
    }

    [TestMethod]
    public async Task The_owner_can_delete_their_personal_vault()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");

        await ReadAsync(await SendAsync(ana, HttpMethod.Delete, $"/vaults/{ana.PersonalVaultId}"), HttpStatusCode.NoContent);

        Assert.AreEqual(0, await InDatabaseAsync(c => c.Vaults.CountAsync()));
    }
}