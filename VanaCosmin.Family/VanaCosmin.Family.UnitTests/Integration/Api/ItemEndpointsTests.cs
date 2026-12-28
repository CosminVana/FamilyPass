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
public sealed class ItemEndpointsTests : IDisposable
{
    private readonly ApiFactory _factory = new ApiFactory()
        .WithSetting("Serilog:MinimumLevel:Default", "Verbose")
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

    private Task<Vault> AddSharedVaultAsync(Account owner, params VaultSeeding.Member[] members)
    {
        using var scope = _factory.Services.CreateScope();
        return Task.FromResult(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AddVault(owner.UserId, members));
    }

    private async Task<T> InDatabaseAsync<T>(Func<ApplicationDbContext, Task<T>> query)
    {
        using var scope = _factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<ApplicationDbContext>());
    }

    private static HttpRequestMessage Json(HttpMethod method, string url, object body, byte[]? authKey)
    {
        var request = new HttpRequestMessage(method, url) { Content = JsonContent.Create(body) };
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(authKey));
        return request;
    }

    private static object NewItem(Guid? id = null, int keyVersion = 1, byte[]? payload = null) => new
    {
        id = id ?? Guid.NewGuid(),
        encryptedItemKey = CryptoBlobFactory.WrappedKey(),
        itemKeyVaultKeyVersion = keyVersion,
        encryptedPayload = payload ?? CryptoBlobFactory.Create(256),
    };

    private static Task<HttpResponseMessage> CreateAsync(Account account, Guid vaultId, object item, bool withAuthKey = true) =>
        account.Client.SendAsync(Json(HttpMethod.Post, $"/vaults/{vaultId}/items", item, withAuthKey ? account.AuthKey : null));

    private static Task<HttpResponseMessage> UpdateAsync(Account account, Guid vaultId, JsonElement current, byte[]? payload = null, int? revision = null, string? rowVersion = null, bool withAuthKey = true) =>
        account.Client.SendAsync(Json(HttpMethod.Put, $"/vaults/{vaultId}/items/{current.GetProperty("id").GetGuid()}", new
        {
            encryptedPayload = payload ?? CryptoBlobFactory.Create(256),
            revision = revision ?? current.GetProperty("revision").GetInt32() + 1,
            rowVersion = rowVersion ?? current.GetProperty("rowVersion").GetString(),
        }, withAuthKey ? account.AuthKey : null));

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.AreEqual(expected, response.StatusCode, text);
        return text.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(text);
    }

    [TestMethod]
    public async Task Items_need_a_session()
    {
        var client = _factory.CreateHttpsClient();
        var url = $"/vaults/{Guid.NewGuid()}/items";

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync(url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync($"{url}/{Guid.NewGuid()}")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync(url, NewItem())).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync($"{url}/{Guid.NewGuid()}", new { })).StatusCode);
    }

    [TestMethod]
    public async Task Creating_returns_201_with_a_location_and_the_item_reads_back_as_ciphertext_only()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var item = NewItem();

        var response = await CreateAsync(ana, ana.PersonalVaultId, item);

        var created = await ReadAsync(response, HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();
        StringAssert.EndsWith(response.Headers.Location!.ToString(), $"/vaults/{ana.PersonalVaultId}/items/{id}");
        Assert.AreEqual(1, created.GetProperty("revision").GetInt32());
        Assert.AreEqual(ana.UserId, created.GetProperty("updatedByUserId").GetGuid());
        Assert.IsTrue(created.TryGetProperty("rowVersion", out _));

        var read = await ReadAsync(await ana.Client.GetAsync(response.Headers.Location), HttpStatusCode.OK);
        Assert.AreEqual(created.GetProperty("encryptedPayload").GetString(), read.GetProperty("encryptedPayload").GetString());
        var list = await ReadAsync(await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items"), HttpStatusCode.OK);
        Assert.AreEqual(1, list.GetArrayLength());
        Assert.AreEqual(id, list[0].GetProperty("id").GetGuid());
        Assert.AreEqual(JsonValueKind.Null, list[0].GetProperty("deletedAt").ValueKind);

        var stored = await InDatabaseAsync(c => c.Items.AsNoTracking().SingleAsync());
        CollectionAssert.AreEqual(Convert.FromBase64String(created.GetProperty("encryptedPayload").GetString()!), stored.EncryptedPayload);
    }

    [TestMethod]
    public async Task Creating_needs_the_auth_key()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");

        var without = await CreateAsync(ana, ana.PersonalVaultId, NewItem(), withAuthKey: false);
        var wrong = await ana.Client.SendAsync(Json(HttpMethod.Post, $"/vaults/{ana.PersonalVaultId}/items", NewItem(), new byte[32]));

        Assert.AreEqual(HttpStatusCode.Forbidden, without.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, wrong.StatusCode);
        Assert.AreEqual(0, await InDatabaseAsync(c => c.Items.CountAsync()));
    }

    [TestMethod]
    public async Task Malformed_items_are_refused_with_400()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var tooBig = NewItem(payload: CryptoBlobFactory.OfTotalLength(64 * 1024 + 1));
        var badKey = new { id = Guid.NewGuid(), encryptedItemKey = CryptoBlobFactory.Create(10), itemKeyVaultKeyVersion = 1, encryptedPayload = CryptoBlobFactory.Create(256) };
        var noId = new { encryptedItemKey = CryptoBlobFactory.WrappedKey(), itemKeyVaultKeyVersion = 1, encryptedPayload = CryptoBlobFactory.Create(256) };
        var oldKeyVersion = NewItem(keyVersion: 2);

        foreach (var body in new object[] { tooBig, badKey, noId, oldKeyVersion })
            Assert.AreEqual(HttpStatusCode.BadRequest, (await CreateAsync(ana, ana.PersonalVaultId, body)).StatusCode);
        Assert.AreEqual(0, await InDatabaseAsync(c => c.Items.CountAsync()));
    }

    [TestMethod]
    public async Task An_id_that_exists_is_a_409()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var id = Guid.NewGuid();
        await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem(id)), HttpStatusCode.Created);

        var again = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem(id)), HttpStatusCode.Conflict);

        Assert.IsTrue(again.GetProperty("errors").TryGetProperty("Conflict", out _));
    }

    [TestMethod]
    public async Task Permissions_per_role_and_the_404_for_everyone_else()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var viewer = await RegisterAndSignInAsync("viewer@example.com");
        var editor = await RegisterAndSignInAsync("editor@example.com");
        var pending = await RegisterAndSignInAsync("pending@example.com");
        var expired = await RegisterAndSignInAsync("expired@example.com");
        var stranger = await RegisterAndSignInAsync("stranger@example.com");
        var vault = await AddSharedVaultAsync(ana,
            new VaultSeeding.Member(viewer.UserId, VaultPermission.View),
            new VaultSeeding.Member(editor.UserId, VaultPermission.Edit),
            new VaultSeeding.Member(pending.UserId, VaultPermission.Manage, VaultMemberStatus.PendingKey),
            new VaultSeeding.Member(expired.UserId, VaultPermission.Manage, ExpiresAt: DateTime.UtcNow.AddMinutes(-1)));
        var item = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var itemUrl = $"/vaults/{vault.Id}/items/{item.GetProperty("id").GetGuid()}";

        Assert.AreEqual(HttpStatusCode.OK, (await viewer.Client.GetAsync($"/vaults/{vault.Id}/items")).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await viewer.Client.GetAsync(itemUrl)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await CreateAsync(viewer, vault.Id, NewItem())).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await UpdateAsync(viewer, vault.Id, item)).StatusCode);

        Assert.AreEqual(HttpStatusCode.Created, (await CreateAsync(editor, vault.Id, NewItem())).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await UpdateAsync(editor, vault.Id, item)).StatusCode);

        foreach (var outsider in new[] { stranger, pending, expired })
        {
            Assert.AreEqual(HttpStatusCode.NotFound, (await outsider.Client.GetAsync($"/vaults/{vault.Id}/items")).StatusCode);
            Assert.AreEqual(HttpStatusCode.NotFound, (await outsider.Client.GetAsync(itemUrl)).StatusCode);
            Assert.AreEqual(HttpStatusCode.NotFound, (await CreateAsync(outsider, vault.Id, NewItem())).StatusCode);
            Assert.AreEqual(HttpStatusCode.NotFound, (await UpdateAsync(outsider, vault.Id, item)).StatusCode);
        }
        Assert.AreEqual(HttpStatusCode.NotFound, (await ana.Client.GetAsync($"/vaults/{Guid.NewGuid()}/items")).StatusCode);
        Assert.AreEqual(2, await InDatabaseAsync(c => c.Items.CountAsync(i => i.VaultId == vault.Id)));
    }

    [TestMethod]
    public async Task An_item_is_only_reachable_through_its_own_vault()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var bob = await RegisterAndSignInAsync("bob@example.com");
        var item = await ReadAsync(await CreateAsync(bob, bob.PersonalVaultId, NewItem()), HttpStatusCode.Created);
        var id = item.GetProperty("id").GetGuid();

        Assert.AreEqual(HttpStatusCode.NotFound, (await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items/{id}")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await UpdateAsync(ana, ana.PersonalVaultId, item)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await ana.Client.GetAsync($"/vaults/{bob.PersonalVaultId}/items/{id}")).StatusCode);
    }

    [TestMethod]
    public async Task Editing_returns_the_new_version_and_a_stale_row_version_is_a_409_with_the_current_item()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var bob = await RegisterAndSignInAsync("bob@example.com");
        var vault = await AddSharedVaultAsync(ana, new VaultSeeding.Member(bob.UserId, VaultPermission.Edit));
        var original = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var bobsPayload = CryptoBlobFactory.Create(400);

        var bobsEdit = await ReadAsync(await UpdateAsync(bob, vault.Id, original, bobsPayload), HttpStatusCode.OK);
        var anasEdit = await ReadAsync(await UpdateAsync(ana, vault.Id, original), HttpStatusCode.Conflict);

        Assert.AreEqual(2, bobsEdit.GetProperty("revision").GetInt32());
        Assert.AreNotEqual(original.GetProperty("rowVersion").GetString(), bobsEdit.GetProperty("rowVersion").GetString());
        Assert.IsTrue(anasEdit.GetProperty("errors").TryGetProperty("Conflict", out _));
        var current = anasEdit.GetProperty("result");
        Assert.AreEqual(2, current.GetProperty("revision").GetInt32());
        Assert.AreEqual(Convert.ToBase64String(bobsPayload), current.GetProperty("encryptedPayload").GetString());
        Assert.AreEqual(bobsEdit.GetProperty("rowVersion").GetString(), current.GetProperty("rowVersion").GetString());

        var retry = await ReadAsync(await UpdateAsync(ana, vault.Id, current), HttpStatusCode.OK);
        Assert.AreEqual(3, retry.GetProperty("revision").GetInt32());
    }

    [TestMethod]
    public async Task Editing_needs_the_auth_key_and_the_next_revision()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var item = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem()), HttpStatusCode.Created);

        Assert.AreEqual(HttpStatusCode.Forbidden, (await UpdateAsync(ana, ana.PersonalVaultId, item, withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await UpdateAsync(ana, ana.PersonalVaultId, item, revision: 3)).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await UpdateAsync(ana, ana.PersonalVaultId, item, revision: 1)).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await UpdateAsync(ana, ana.PersonalVaultId, item, rowVersion: "")).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await UpdateAsync(ana, ana.PersonalVaultId, item, payload: CryptoBlobFactory.OfTotalLength(64 * 1024 + 1))).StatusCode);
        Assert.AreEqual(1, (await InDatabaseAsync(c => c.Items.AsNoTracking().SingleAsync())).Revision);
    }

    [TestMethod]
    public async Task The_history_lists_earlier_versions_newest_first_for_members_who_can_view()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var viewer = await RegisterAndSignInAsync("viewer@example.com");
        var pending = await RegisterAndSignInAsync("pending@example.com");
        var stranger = await RegisterAndSignInAsync("stranger@example.com");
        var vault = await AddSharedVaultAsync(ana,
            new VaultSeeding.Member(viewer.UserId, VaultPermission.View),
            new VaultSeeding.Member(pending.UserId, VaultPermission.Manage, VaultMemberStatus.PendingKey));
        var first = CryptoBlobFactory.Create(300);
        var second = CryptoBlobFactory.Create(301);
        var item = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem(payload: first)), HttpStatusCode.Created);
        item = await ReadAsync(await UpdateAsync(ana, vault.Id, item, second), HttpStatusCode.OK);
        item = await ReadAsync(await UpdateAsync(ana, vault.Id, item), HttpStatusCode.OK);
        var url = $"/vaults/{vault.Id}/items/{item.GetProperty("id").GetGuid()}/revisions";

        var history = await ReadAsync(await viewer.Client.GetAsync(url), HttpStatusCode.OK);

        Assert.AreEqual(2, history.GetArrayLength());
        Assert.AreEqual(2, history[0].GetProperty("revision").GetInt32());
        Assert.AreEqual(Convert.ToBase64String(second), history[0].GetProperty("encryptedPayload").GetString());
        Assert.AreEqual(1, history[1].GetProperty("revision").GetInt32());
        Assert.AreEqual(Convert.ToBase64String(first), history[1].GetProperty("encryptedPayload").GetString());
        Assert.AreEqual(ana.UserId, history[0].GetProperty("createdByUserId").GetGuid());
        Assert.IsTrue(history[0].TryGetProperty("createdAt", out _));
        Assert.AreEqual(HttpStatusCode.NotFound, (await stranger.Client.GetAsync(url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await pending.Client.GetAsync(url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await ana.Client.GetAsync($"/vaults/{vault.Id}/items/{Guid.NewGuid()}/revisions")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items/{item.GetProperty("id").GetGuid()}/revisions")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await _factory.CreateHttpsClient().GetAsync(url)).StatusCode);
    }

    [TestMethod]
    public async Task Twelve_edits_leave_exactly_ten_revisions()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var item = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem()), HttpStatusCode.Created);

        for (var edit = 0; edit < 12; edit++)
            item = await ReadAsync(await UpdateAsync(ana, ana.PersonalVaultId, item), HttpStatusCode.OK);

        Assert.AreEqual(13, item.GetProperty("revision").GetInt32());
        Assert.AreEqual(10, await InDatabaseAsync(c => c.ItemRevisions.CountAsync()));
    }

    [TestMethod]
    public async Task The_trash_is_listed_separately()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var live = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem()), HttpStatusCode.Created);
        var trashed = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem()), HttpStatusCode.Created);
        var trashedId = trashed.GetProperty("id").GetGuid();
        await InDatabaseAsync(async c =>
        {
            await c.Items.Where(i => i.Id == trashedId).ExecuteUpdateAsync(s => s.SetProperty(i => i.DeletedAt, DateTime.UtcNow));
            return 0;
        });

        var items = await ReadAsync(await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items"), HttpStatusCode.OK);
        var trash = await ReadAsync(await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items?deleted=true"), HttpStatusCode.OK);

        Assert.AreEqual(live.GetProperty("id").GetGuid(), items.EnumerateArray().Single().GetProperty("id").GetGuid());
        Assert.AreEqual(trashedId, trash.EnumerateArray().Single().GetProperty("id").GetGuid());
    }

    [TestMethod]
    public async Task Trashing_restoring_and_purging_follow_the_permission_matrix_and_need_the_auth_key()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var viewer = await RegisterAndSignInAsync("viewer@example.com");
        var editor = await RegisterAndSignInAsync("editor@example.com");
        var stranger = await RegisterAndSignInAsync("stranger@example.com");
        var vault = await AddSharedVaultAsync(ana,
            new VaultSeeding.Member(viewer.UserId, VaultPermission.View),
            new VaultSeeding.Member(editor.UserId, VaultPermission.Edit));
        var item = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var url = $"/vaults/{vault.Id}/items/{item.GetProperty("id").GetGuid()}";
        Task<HttpResponseMessage> Send(Account account, HttpMethod method, string path, bool withAuthKey = true) =>
            account.Client.SendAsync(Json(method, path, new { }, withAuthKey ? account.AuthKey : null));

        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(viewer, HttpMethod.Delete, url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await Send(stranger, HttpMethod.Delete, url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(editor, HttpMethod.Delete, url, withAuthKey: false)).StatusCode);
        Assert.AreEqual(0, await InDatabaseAsync(c => c.Items.CountAsync(i => i.DeletedAt != null)));

        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(editor, HttpMethod.Delete, url)).StatusCode);
        var trash = await ReadAsync(await viewer.Client.GetAsync($"/vaults/{vault.Id}/items?deleted=true"), HttpStatusCode.OK);
        Assert.AreEqual(1, trash.GetArrayLength());
        Assert.AreNotEqual(JsonValueKind.Null, trash[0].GetProperty("purgeAt").ValueKind);
        Assert.AreEqual(0, (await ReadAsync(await viewer.Client.GetAsync($"/vaults/{vault.Id}/items"), HttpStatusCode.OK)).GetArrayLength());

        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(viewer, HttpMethod.Post, $"{url}/restore")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(viewer, HttpMethod.Delete, $"{url}?permanent=true")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(editor, HttpMethod.Post, $"{url}/restore", withAuthKey: false)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await Send(stranger, HttpMethod.Post, $"{url}/restore")).StatusCode);

        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(editor, HttpMethod.Post, $"{url}/restore")).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await viewer.Client.GetAsync(url)).StatusCode);
        Assert.AreEqual(1, (await ReadAsync(await viewer.Client.GetAsync($"/vaults/{vault.Id}/items"), HttpStatusCode.OK)).GetArrayLength());

        Assert.AreEqual(HttpStatusCode.BadRequest, (await Send(editor, HttpMethod.Delete, $"{url}?permanent=true")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(editor, HttpMethod.Delete, url)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(editor, HttpMethod.Delete, $"{url}?permanent=true")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await viewer.Client.GetAsync(url)).StatusCode);
        Assert.AreEqual(0, await InDatabaseAsync(c => c.Items.CountAsync()));

        var actions = await InDatabaseAsync(c => c.AuditLogs.AsNoTracking()
            .Where(a => a.TargetType == AuditTargetType.Item).OrderBy(a => a.Timestamp).Select(a => a.Action).ToListAsync());
        CollectionAssert.AreEqual(
            new[] { AuditAction.ItemCreated, AuditAction.ItemTrashed, AuditAction.ItemRestored, AuditAction.ItemTrashed, AuditAction.ItemPurged },
            actions);
    }

    [TestMethod]
    public async Task Emptying_the_trash_follows_the_permission_matrix_and_needs_the_auth_key()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var viewer = await RegisterAndSignInAsync("viewer@example.com");
        var editor = await RegisterAndSignInAsync("editor@example.com");
        var stranger = await RegisterAndSignInAsync("stranger@example.com");
        var vault = await AddSharedVaultAsync(ana,
            new VaultSeeding.Member(viewer.UserId, VaultPermission.View),
            new VaultSeeding.Member(editor.UserId, VaultPermission.Edit));
        var trashed = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var live = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var items = $"/vaults/{vault.Id}/items";
        Task<HttpResponseMessage> Send(Account account, string path, bool withAuthKey = true) =>
            account.Client.SendAsync(Json(HttpMethod.Delete, path, new { }, withAuthKey ? account.AuthKey : null));
        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(ana, $"{items}/{trashed.GetProperty("id").GetGuid()}")).StatusCode);

        Assert.AreEqual(HttpStatusCode.BadRequest, (await Send(editor, items)).StatusCode, "deleted=true is required");
        Assert.AreEqual(HttpStatusCode.BadRequest, (await Send(editor, $"{items}?deleted=false")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(viewer, $"{items}?deleted=true")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await Send(stranger, $"{items}?deleted=true")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await Send(editor, $"{items}?deleted=true", withAuthKey: false)).StatusCode);
        Assert.AreEqual(2, await InDatabaseAsync(c => c.Items.CountAsync()));

        Assert.AreEqual(HttpStatusCode.NoContent, (await Send(editor, $"{items}?deleted=true")).StatusCode);

        var remaining = await InDatabaseAsync(c => c.Items.AsNoTracking().Select(i => i.Id).ToListAsync());
        CollectionAssert.AreEqual(new[] { live.GetProperty("id").GetGuid() }, remaining);
        Assert.AreEqual(1, await InDatabaseAsync(c => c.AuditLogs.CountAsync(a => a.Action == AuditAction.ItemPurged)));
    }

    [TestMethod]
    public async Task Creating_and_editing_are_audited_with_ids_only()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var item = await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem()), HttpStatusCode.Created);
        await ReadAsync(await UpdateAsync(ana, ana.PersonalVaultId, item), HttpStatusCode.OK);

        var entries = await InDatabaseAsync(c => c.AuditLogs.AsNoTracking()
            .Where(a => a.TargetType == AuditTargetType.Item).OrderBy(a => a.Timestamp).ToListAsync());

        CollectionAssert.AreEquivalent(new[] { AuditAction.ItemCreated, AuditAction.ItemUpdated }, entries.Select(e => e.Action).ToArray());
        Assert.IsTrue(entries.All(e => e.TargetId == item.GetProperty("id").GetGuid() && e.ActorUserId == ana.UserId));
        Assert.IsTrue(entries.All(e => e.Details!.Contains(ana.PersonalVaultId.ToString())));
    }

    [TestMethod]
    public async Task Item_requests_and_responses_are_never_logged()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var payload = CryptoBlobFactory.Create(256);
        var base64 = Convert.ToBase64String(payload);

        await ReadAsync(await CreateAsync(ana, ana.PersonalVaultId, NewItem(payload: payload)), HttpStatusCode.Created);
        await ana.Client.GetAsync($"/vaults/{ana.PersonalVaultId}/items");

        var logged = _factory.Logs.Everything();
        Assert.IsFalse(logged.Contains(base64, StringComparison.Ordinal));
        Assert.IsFalse(logged.Contains(Convert.ToBase64String(ana.AuthKey), StringComparison.Ordinal));
    }

    private static Task<HttpResponseMessage> SetFavoriteAsync(Account account, Guid vaultId, Guid id, bool isFavorite, bool withAuthKey = true) =>
        account.Client.SendAsync(Json(HttpMethod.Put, $"/vaults/{vaultId}/items/{id}/favorite", new { isFavorite }, withAuthKey ? account.AuthKey : null));

    private static async Task<bool> IsFavoriteInListAsync(Account account, Guid vaultId, Guid id)
    {
        var list = await ReadAsync(await account.Client.GetAsync($"/vaults/{vaultId}/items"), HttpStatusCode.OK);
        return list.EnumerateArray().Single(i => i.GetProperty("id").GetGuid() == id).GetProperty("isFavorite").GetBoolean();
    }

    [TestMethod]
    public async Task Favorites_are_per_user_need_the_auth_key_and_show_in_the_list()
    {
        var ana = await RegisterAndSignInAsync("ana@example.com");
        var ben = await RegisterAndSignInAsync("ben@example.com");
        var eve = await RegisterAndSignInAsync("eve@example.com");
        var vault = await AddSharedVaultAsync(ana, new VaultSeeding.Member(ben.UserId, VaultPermission.View));
        var created = await ReadAsync(await CreateAsync(ana, vault.Id, NewItem()), HttpStatusCode.Created);
        var id = created.GetProperty("id").GetGuid();
        Assert.IsFalse(created.GetProperty("isFavorite").GetBoolean());

        Assert.AreEqual(HttpStatusCode.Unauthorized,
            (await _factory.CreateHttpsClient().PutAsJsonAsync($"/vaults/{vault.Id}/items/{id}/favorite", new { isFavorite = true })).StatusCode);
        await ReadAsync(await SetFavoriteAsync(ben, vault.Id, id, true, withAuthKey: false), HttpStatusCode.Forbidden);
        await ReadAsync(await SetFavoriteAsync(eve, vault.Id, id, true), HttpStatusCode.NotFound);
        Assert.IsFalse(await IsFavoriteInListAsync(ben, vault.Id, id));

        await ReadAsync(await SetFavoriteAsync(ben, vault.Id, id, true), HttpStatusCode.NoContent);

        Assert.IsTrue(await IsFavoriteInListAsync(ben, vault.Id, id), "a viewer may mark favorites");
        Assert.IsFalse(await IsFavoriteInListAsync(ana, vault.Id, id), "the other member doesn't see it");
        var single = await ReadAsync(await ben.Client.GetAsync($"/vaults/{vault.Id}/items/{id}"), HttpStatusCode.OK);
        Assert.IsTrue(single.GetProperty("isFavorite").GetBoolean());

        await ReadAsync(await SetFavoriteAsync(ben, vault.Id, id, false), HttpStatusCode.NoContent);
        Assert.IsFalse(await IsFavoriteInListAsync(ben, vault.Id, id));
        Assert.AreEqual(0, await InDatabaseAsync(c => c.UserItemPreferences.CountAsync()));
    }
}