using Microsoft.AspNetCore.Mvc;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Reflection;
using System.Text;
using System.Text.Json;
using VanaCosmin.Family.Api.Controllers;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class VaultRotationEndpointsTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    [TestMethod]
    public void Only_the_rotation_endpoint_raises_the_request_size_limit()
    {
        var limits = typeof(VaultsController).GetMethods()
            .Select(m => (m.Name, Limit: m.GetCustomAttribute<RequestSizeLimitAttribute>()))
            .Where(m => m.Limit is not null)
            .ToList();

        Assert.AreEqual("Rotate", limits.Single().Name);
        Assert.AreEqual(VaultErrors.MaxRotationRequestBytes, ((Microsoft.AspNetCore.Http.Metadata.IRequestSizeLimitMetadata)limits.Single().Limit!).MaxRequestBodySize);
    }

    [TestMethod]
    public async Task A_large_rotation_body_is_read_while_other_vault_endpoints_refuse_it()
    {
        var client = _factory.CreateHttpsClient();
        var command = TestRegistration.Command(email: "ana@example.com");
        await client.PostAsJsonAsync("/auth/register",
            new { email = command.Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        var login = await client.PostAsJsonAsync("/auth/login", new { email = command.Email, password = command.LoginPassword, deviceName = "Laptop" });
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var body = JsonSerializer.Serialize(new { encryptedMetadata = Convert.ToBase64String(new byte[1024 * 1024]) });
        HttpRequestMessage Request(HttpMethod method, string url)
        {
            var request = new HttpRequestMessage(method, url) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(command.AuthKey));
            return request;
        }

        var vaultId = Guid.NewGuid();
        var rotate = await client.SendAsync(Request(HttpMethod.Post, $"/vaults/{vaultId}/rotate"));
        var metadata = await client.SendAsync(Request(HttpMethod.Put, $"/vaults/{vaultId}/metadata"));

        Assert.AreNotEqual(HttpStatusCode.RequestEntityTooLarge, rotate.StatusCode);
        Assert.AreEqual(HttpStatusCode.RequestEntityTooLarge, metadata.StatusCode);
    }
}