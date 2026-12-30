using System.Net;
using VanaCosmin.Family.Api.Services;

namespace VanaCosmin.Family.UnitTests.Api.Services;

[TestClass]
public sealed class ClientNetworkTests
{
    [TestMethod]
    [DataRow("203.0.113.7", "203.0.113.7")]
    [DataRow("::ffff:203.0.113.7", "203.0.113.7")]
    [DataRow("2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64")]
    [DataRow("2001:db8:1:2::9", "2001:db8:1:2::/64")]
    public void Ipv4_counts_per_address_and_ipv6_per_network(string address, string expected) =>
        Assert.AreEqual(expected, ClientNetwork.Of(IPAddress.Parse(address)));

    [TestMethod]
    public void A_missing_address_is_unknown() => Assert.AreEqual("unknown", ClientNetwork.Of(null));
}