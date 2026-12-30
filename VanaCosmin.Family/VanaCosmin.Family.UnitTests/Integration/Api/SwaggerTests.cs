using Microsoft.Extensions.DependencyInjection;
using Swashbuckle.AspNetCore.Swagger;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class SwaggerTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    [TestMethod]
    public void Every_endpoint_can_be_described()
    {
        using var scope = _factory.Services.CreateScope();

        var document = scope.ServiceProvider.GetRequiredService<ISwaggerProvider>().GetSwagger("v1");

        Assert.IsTrue(document.Paths.ContainsKey("/account"));
        Assert.IsTrue(document.Paths.ContainsKey("/vaults/{id}/rotate"));
    }
}