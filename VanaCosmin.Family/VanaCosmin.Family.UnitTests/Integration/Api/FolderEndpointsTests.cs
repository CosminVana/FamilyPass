using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class FolderEndpointsTests : IDisposable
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

    private Vault AddSharedVault(Account owner, params VaultSeeding.Member[] members)
    {
        using var scope = _factory.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AddVault(owner.UserId, members);
    }

    private async Task<T> InDatabaseAsync<T>(Func<ApplicationDbContext, Task<T>> query)
    {
        using var scope = _factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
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

    private static object NewFolder(Guid? id = null, Guid? parentId = null) => new
    {
        id = id ?? Guid.NewGuid(),
        parentFolderId = parentId,
        encryptedName = CryptoBlobFactory.Create(256),
        keyVersion = 1,
    };

    private static Task<HttpResponseMessage> CreateAsync(Account account, Guid vaultId, object folder, bool withAuthKey = true) =>
        SendAsync(account, HttpMethod.Post, $"/vaults/{vaultId}/folders", folder, withAuthKey);

    private static Task<HttpResponseMessage> UpdateAsync(Account account, Guid vaultId, JsonElement current, Guid? parentId, string? rowVersion = null, bool withAuthKey = true) =>
        SendAsync(account, HttpMethod.Put, $"/vaults/{vaultId}/folders/{current.GetProperty("id").GetGuid()}", new
        {
            parentFolderId = parentId,
            encryptedName = CryptoBlobFactory.Create(256),
            keyVersion = 1,
            rowVersion = rowVersion ?? current.GetProperty("rowVersion").GetString(),
        }, withAuthKey);

    private static Task<HttpResponseMessage> DeleteAsync(Account account, Guid vaultId, Guid id, bool withAuthKey = true) =>
        SendAsync(account, HttpMethod.Delete, $"/vaults/{vaultId}/folders/{id}", withAuthKey: withAuthKey);

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.AreEqual(expected, response.StatusCode, text);
        return text.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(text);
    }

    [TestMethod]
    public async Task Folders_need_a_session()
    {
        var client = _factory.CreateHttpsClient();
        var url = $"/vaults/{Guid.NewGuid()}/folders";

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync(url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(url, NewFolder())).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync($"{url}/{Guid.NewGuid()}", new { })).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.DeleteAsync($"{url}/{Guid.NewGuid()}")).StatusCode);
    }

    [TestMethod]
    public async Task Create_move_rename_and_delete_a_folder_tree()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var vaultId = ana.PersonalVaultId;
        var banking = await ReadAsync(await CreateAsync(ana, vaultId, NewFolder()), HttpStatusCode.Created);
        var bankingId = banking.GetProperty("id").GetGuid();
        var cards = await ReadAsync(await CreateAsync(ana, vaultId, NewFolder(parentId: bankingId)), HttpStatusCode.Created);
        var cardsId = cards.GetProperty("id").GetGuid();
        var item = await ReadAsync(await SendAsync(ana, HttpMethod.Post, $"/vaults/{vaultId}/items", new
        {
            id = Guid.NewGuid(),
            folderId = cardsId,
            encryptedItemKey = CryptoBlobFactory.WrappedKey(),
            itemKeyVaultKeyVersion = 1,
            encryptedPayload = CryptoBlobFactory.Create(256),
        }), HttpStatusCode.Created);
        Assert.AreEqual(cardsId, item.GetProperty("folderId").GetGuid());

        var list = await ReadAsync(await ana.Client.GetAsync($"/vaults/{vaultId}/folders"), HttpStatusCode.OK);
        Assert.AreEqual(2, list.GetArrayLength());
        Assert.AreEqual(bankingId, list.EnumerateArray().Single(f => f.GetProperty("id").GetGuid() == cardsId).GetProperty("parentFolderId").GetGuid());

        var cycle = await ReadAsync(await UpdateAsync(ana, vaultId, banking, cardsId), HttpStatusCode.BadRequest);
        Assert.IsTrue(cycle.GetProperty("errors").TryGetProperty("ParentFolderId", out _));
        var moved = await ReadAsync(await UpdateAsync(ana, vaultId, cards, null), HttpStatusCode.OK);
        Assert.AreEqual(JsonValueKind.Null, moved.GetProperty("parentFolderId").ValueKind);
        var back = await ReadAsync(await UpdateAsync(ana, vaultId, moved, bankingId), HttpStatusCode.OK);

        await ReadAsync(await DeleteAsync(ana, vaultId, bankingId), HttpStatusCode.NoContent);
        var after = await ReadAsync(await ana.Client.GetAsync($"/vaults/{vaultId}/folders"), HttpStatusCode.OK);
        Assert.AreEqual(1, after.GetArrayLength());
        Assert.AreEqual(back.GetProperty("id").GetGuid(), after[0].GetProperty("id").GetGuid());
        Assert.AreEqual(JsonValueKind.Null, after[0].GetProperty("parentFolderId").ValueKind);
        Assert.AreEqual(cardsId, await InDatabaseAsync(c => c.Items.Select(i => i.FolderId).SingleAsync()));
        Assert.AreEqual(1, await InDatabaseAsync(c => c.AuditLogs.CountAsync(a => a.Action == AuditAction.FolderDeleted)));
    }

    [TestMethod]
    public async Task Changes_need_the_auth_key()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var folder = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewFolder()), HttpStatusCode.Created);

        Assert.AreEqual(HttpStatusCode.Forbidden, (await CreateAsync(ana, ana.PersonalVaultId, NewFolder(), withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await UpdateAsync(ana, ana.PersonalVaultId, folder, null, withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await DeleteAsync(ana, ana.PersonalVaultId, folder.GetProperty("id").GetGuid(), withAuthKey: false)).StatusCode);
        Assert.AreEqual(1, await InDatabaseAsync(c => c.Folders.CountAsync()));
    }

    [TestMethod]
    public async Task Permissions_per_role_and_the_404_for_everyone_else()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var viewer = await RegisterAndSignInAsync("viewer@example.com");
        var editor = await RegisterAndSignInAsync("editor@example.com");
        var stranger = await RegisterAndSignInAsync("stranger@example.com");
        var vault = AddSharedVault(ana,
            new VaultSeeding.Member(viewer.UserId, VaultPermission.View),
            new VaultSeeding.Member(editor.UserId, VaultPermission.Edit));
        var folder = await ReadAsync(await CreateAsync(ana, vault.Id, NewFolder()), HttpStatusCode.Created);
        var folderId = folder.GetProperty("id").GetGuid();

        Assert.AreEqual(HttpStatusCode.OK, (await viewer.Client.GetAsync($"/vaults/{vault.Id}/folders")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await CreateAsync(viewer, vault.Id, NewFolder())).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await UpdateAsync(viewer, vault.Id, folder, null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await DeleteAsync(viewer, vault.Id, folderId)).StatusCode);

        Assert.AreEqual(HttpStatusCode.Created, (await CreateAsync(editor, vault.Id, NewFolder(parentId: folderId))).StatusCode);
        folder = await ReadAsync(await UpdateAsync(editor, vault.Id, folder, null), HttpStatusCode.OK);

        Assert.AreEqual(HttpStatusCode.NotFound, (await stranger.Client.GetAsync($"/vaults/{vault.Id}/folders")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await CreateAsync(stranger, vault.Id, NewFolder())).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await UpdateAsync(stranger, vault.Id, folder, null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await DeleteAsync(stranger, vault.Id, folderId)).StatusCode);

        Assert.AreEqual(HttpStatusCode.NoContent, (await DeleteAsync(editor, vault.Id, folderId)).StatusCode);
    }

    [TestMethod]
    public async Task A_taken_id_and_a_stale_row_version_are_409()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var id = Guid.NewGuid();
        var folder = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewFolder(id)), HttpStatusCode.Created);

        var taken = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewFolder(id)), HttpStatusCode.Conflict);
        var renamed = await ReadAsync(await UpdateAsync(ana, ana.PersonalVaultId, folder, null), HttpStatusCode.OK);
        var stale = await ReadAsync(await UpdateAsync(ana, ana.PersonalVaultId, folder, null), HttpStatusCode.Conflict);

        Assert.IsTrue(taken.GetProperty("errors").TryGetProperty("Conflict", out _));
        Assert.AreEqual(renamed.GetProperty("rowVersion").GetString(), stale.GetProperty("result").GetProperty("rowVersion").GetString());
    }

    [TestMethod]
    public async Task An_item_cannot_be_put_into_a_folder_of_another_vault()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var shared = AddSharedVault(ana);
        var folder = await ReadAsync(await CreateAsync(ana, shared.Id, NewFolder()), HttpStatusCode.Created);

        var response = await SendAsync(ana, HttpMethod.Post, $"/vaults/{ana.PersonalVaultId}/items", new
        {
            id = Guid.NewGuid(),
            folderId = folder.GetProperty("id").GetGuid(),
            encryptedItemKey = CryptoBlobFactory.WrappedKey(),
            itemKeyVaultKeyVersion = 1,
            encryptedPayload = CryptoBlobFactory.Create(256),
        });

        var body = await ReadAsync(response, HttpStatusCode.BadRequest);
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("FolderId", out _));
    }
}