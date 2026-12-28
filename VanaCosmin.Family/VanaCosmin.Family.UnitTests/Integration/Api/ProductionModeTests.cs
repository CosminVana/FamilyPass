using Microsoft.AspNetCore.Hosting;
using System.Net;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class ProductionModeTests : IDisposable
{
    private readonly ApiFactory _factory = new ApiFactory()
        .WithSetting("AllowedHosts", "localhost")
        .WithSetting("RegistrationConfig:AutoConfirmEmail", "false");

    public void Dispose() => _factory.Dispose();

    private HttpClient Production() =>
        _factory.WithWebHostBuilder(builder => builder.UseEnvironment("Production"))
            .CreateClient(new() { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });

    [TestMethod]
    public async Task Swagger_is_not_served()
    {
        var client = Production();

        Assert.AreEqual(HttpStatusCode.NotFound, (await client.GetAsync("/swagger/v1/swagger.json")).StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, (await client.GetAsync("/swagger/index.html")).StatusCode);
    }

    [TestMethod]
    public async Task Health_answers_anonymously_without_data_and_with_the_security_headers()
    {
        var response = await Production().GetAsync(HealthInitialization.Path);

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
        Assert.AreEqual("Healthy", await response.Content.ReadAsStringAsync());
        Assert.AreEqual("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
    }

    [TestMethod]
    public async Task Requests_for_another_host_are_refused()
    {
        var client = Production();
        using var request = new HttpRequestMessage(HttpMethod.Get, HealthInitialization.Path);
        request.Headers.Host = "evil.example";

        Assert.AreEqual(HttpStatusCode.BadRequest, (await client.SendAsync(request)).StatusCode);
    }

    [TestMethod]
    public void A_development_only_setting_stops_the_api_from_starting()
    {
        using var factory = new ApiFactory()
            .WithSetting("AllowedHosts", "*")
            .WithSetting("RegistrationConfig:AutoConfirmEmail", "false");

        var exception = Assert.Throws<Exception>(() =>
            factory.WithWebHostBuilder(builder => builder.UseEnvironment("Production")).CreateClient());

        StringAssert.Contains(exception.ToString(), "AllowedHosts must name the API's host name(s)");
    }
}