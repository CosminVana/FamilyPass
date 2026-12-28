using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class RegistrationEndpointTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private static object Body(Func<UserRegistrationCommand, UserRegistrationCommand>? change = null)
    {
        var command = TestRegistration.Command();
        command = change?.Invoke(command) ?? command;
        return new { email = command.Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle };
    }

    [TestMethod]
    public async Task A_new_account_can_sign_in_right_away()
    {
        var client = _factory.CreateHttpsClient();

        var register = await client.PostAsJsonAsync("/auth/register", Body());
        var login = await client.PostAsJsonAsync("/auth/login",
            new { email = TestRegistration.Email, password = TestRegistration.LoginPassword, deviceName = "Laptop" });

        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.AreEqual(1, await db.UserKeys.CountAsync());
        Assert.AreEqual(1, await db.Vaults.CountAsync());
        Assert.AreEqual(1, await db.VaultMembers.CountAsync());
    }

    [TestMethod]
    public async Task An_invalid_self_signature_is_rejected_with_400()
    {
        var client = _factory.CreateHttpsClient();

        var response = await client.PostAsJsonAsync("/auth/register", Body(c =>
        {
            c.KeyBundle.PublicKeySignature[10] ^= 0xff;
            return c;
        }));

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        StringAssert.Contains(await response.Content.ReadAsStringAsync(), "KeyBundle.PublicKeySignature");
    }

    [TestMethod]
    public async Task Kdf_memory_below_19_MiB_is_rejected_with_400()
    {
        var client = _factory.CreateHttpsClient();

        var response = await client.PostAsJsonAsync("/auth/register", Body(c =>
        {
            c.KeyBundle = c.KeyBundle with { KdfMemoryKiB = 18 * 1024 };
            return c;
        }));

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        StringAssert.Contains(await response.Content.ReadAsStringAsync(), "KeyBundle.KdfMemoryKiB");
    }

    [TestMethod]
    public async Task Registering_an_existing_email_answers_like_a_new_registration()
    {
        var client = _factory.CreateHttpsClient();
        await client.PostAsJsonAsync("/auth/register", Body());

        var second = await client.PostAsJsonAsync("/auth/register", Body());

        Assert.AreEqual(HttpStatusCode.OK, second.StatusCode);
        using var scope = _factory.Services.CreateScope();
        Assert.AreEqual(1, await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Users.CountAsync());
    }

    [TestMethod]
    public async Task The_request_body_is_never_logged()
    {
        var command = TestRegistration.Command();
        var client = _factory.CreateHttpsClient();

        await client.PostAsJsonAsync("/auth/register", new
        {
            email = command.Email,
            loginPassword = command.LoginPassword,
            authKey = command.AuthKey,
            keyBundle = command.KeyBundle,
        });

        var logged = _factory.Logs.Everything();
        Assert.IsFalse(logged.Contains(command.LoginPassword));
        Assert.IsFalse(logged.Contains(Convert.ToBase64String(command.AuthKey)));
        Assert.IsFalse(logged.Contains(Convert.ToBase64String(command.KeyBundle.EncryptedAccountKey)));
    }
}