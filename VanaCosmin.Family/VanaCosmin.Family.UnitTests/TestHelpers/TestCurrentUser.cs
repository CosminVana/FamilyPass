using System.Security.Claims;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed record TestCurrentUser(string Id, string? Name, ClaimsPrincipal Principal) : ICurrentUser
{
    public Guid UserId => Guid.Parse(Id);

    public static TestCurrentUser Create(Guid? id = null, string name = "user@example.com", params Claim[] extraClaims)
    {
        var userId = (id ?? Guid.NewGuid()).ToString();
        Claim[] claims =
        [
            new(ClaimTypes.NameIdentifier, userId),
            new(ClaimTypes.Name, name),
            .. extraClaims
        ];

        return new TestCurrentUser(userId, name, new ClaimsPrincipal(new ClaimsIdentity(claims, "Test")));
    }
}