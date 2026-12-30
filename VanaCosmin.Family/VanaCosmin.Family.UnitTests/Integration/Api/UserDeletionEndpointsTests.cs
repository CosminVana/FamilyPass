using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class UserDeletionEndpointsTests : IDisposable
{
    private const string AnaEmail = "ana@example.com";
    private const string Preview = $"/users/deletion-preview?email={AnaEmail}";

    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private async Task<(HttpClient Client, UserRegistrationCommand Account)> SignedInAsync(string email, string? extraRole = null)
    {
        var client = _factory.CreateHttpsClient();
        var account = TestRegistration.Command(email: email);
        await client.PostAsJsonAsync("/auth/register",
            new { email = account.Email, loginPassword = account.LoginPassword, authKey = account.AuthKey, keyBundle = account.KeyBundle });
        if (extraRole is not null)
        {
            using var scope = _factory.Services.CreateScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.IsTrue((await users.AddToRoleAsync((await users.FindByEmailAsync(email))!, extraRole)).Succeeded);
        }

        await UseTokenOfAsync(client, "/auth/login", new { email = account.Email, password = account.LoginPassword });
        return (client, account);
    }

    private static async Task UseTokenOfAsync(HttpClient client, string url, object body)
    {
        var response = await client.PostAsJsonAsync(url, body);
        var token = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }

    private static Task<HttpResponseMessage> DeleteAsync(HttpClient client, Guid userId, byte[]? authKey = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, $"/users/{userId}") { Content = JsonContent.Create(new { newFamilyOwners = Array.Empty<object>() }) };
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(authKey));
        return client.SendAsync(request);
    }

    [TestMethod]
    public async Task Other_people_are_refused()
    {
        var (_, ana) = await SignedInAsync(AnaEmail);
        var (bob, account) = await SignedInAsync("bob@example.com", Roles.Administrator);
        var nobody = _factory.CreateHttpsClient();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await nobody.GetAsync(Preview)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await DeleteAsync(nobody, ana.KeyBundle.UserId)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await bob.GetAsync(Preview)).StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, (await DeleteAsync(bob, ana.KeyBundle.UserId, account.AuthKey)).StatusCode);
    }

    [TestMethod]
    public async Task An_administrator_deletes_an_account_with_both_passwords_and_it_is_gone_at_once()
    {
        var (anaClient, ana) = await SignedInAsync(AnaEmail);
        var (admin, account) = await SignedInAsync("admin@example.com", Roles.GlobalAdministrator);
        var userId = ana.KeyBundle.UserId;

        var preview = await admin.GetFromJsonAsync<JsonElement>(Preview);
        Assert.AreEqual(userId, preview.GetProperty("userId").GetGuid());
        Assert.IsTrue(preview.GetProperty("deletesPersonalVault").GetBoolean());

        Assert.AreEqual(HttpStatusCode.Forbidden, (await DeleteAsync(admin, userId, account.AuthKey)).StatusCode);
        await UseTokenOfAsync(admin, "/auth/step-up", new { password = account.LoginPassword });
        Assert.AreEqual(HttpStatusCode.Forbidden, (await DeleteAsync(admin, userId)).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await anaClient.GetAsync("/account")).StatusCode);

        var deleted = await DeleteAsync(admin, userId, account.AuthKey);

        Assert.AreEqual(HttpStatusCode.NoContent, deleted.StatusCode, await deleted.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await anaClient.GetAsync("/account")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await admin.GetAsync(Preview)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await DeleteAsync(admin, userId, account.AuthKey)).StatusCode);
    }

    [TestMethod]
    public async Task The_own_account_is_refused()
    {
        var (admin, account) = await SignedInAsync("admin@example.com", Roles.GlobalAdministrator);
        await UseTokenOfAsync(admin, "/auth/step-up", new { password = account.LoginPassword });

        Assert.AreEqual(HttpStatusCode.BadRequest, (await DeleteAsync(admin, account.KeyBundle.UserId, account.AuthKey)).StatusCode);
    }
}