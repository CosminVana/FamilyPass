using Microsoft.AspNetCore.Http;
using NSubstitute;
using VanaCosmin.Family.Api.Services;

namespace VanaCosmin.Family.UnitTests.Api.Services;

[TestClass]
public sealed class AuthKeyAccessorTests
{
    private static AuthKeyAccessor AccessorFor(string? header)
    {
        var context = new DefaultHttpContext();
        if (header is not null)
            context.Request.Headers[AuthKeyAccessor.HeaderName] = header;
        var accessor = Substitute.For<IHttpContextAccessor>();
        accessor.HttpContext.Returns(context);
        return new AuthKeyAccessor(accessor);
    }

    [TestMethod]
    public void A_base64_encoded_32_byte_key_is_decoded()
    {
        var key = Enumerable.Range(1, 32).Select(i => (byte)i).ToArray();

        CollectionAssert.AreEqual(key, AccessorFor(Convert.ToBase64String(key)).AuthKey);
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("")]
    [DataRow("not base64!")]
    [DataRow("AAAA")]
    public void A_missing_or_malformed_header_gives_no_key(string? header) =>
        Assert.IsNull(AccessorFor(header).AuthKey);

    [TestMethod]
    public void A_key_of_the_wrong_length_gives_no_key()
    {
        Assert.IsNull(AccessorFor(Convert.ToBase64String(new byte[31])).AuthKey);
        Assert.IsNull(AccessorFor(Convert.ToBase64String(new byte[33])).AuthKey);
        Assert.IsNull(AccessorFor(new string('A', 4096)).AuthKey);
    }

    [TestMethod]
    public void Outside_a_request_there_is_no_key()
    {
        var accessor = Substitute.For<IHttpContextAccessor>();

        Assert.IsNull(new AuthKeyAccessor(accessor).AuthKey);
    }
}