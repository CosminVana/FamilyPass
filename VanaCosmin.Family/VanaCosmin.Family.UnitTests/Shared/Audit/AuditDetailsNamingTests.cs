using System.Reflection;
using VanaCosmin.Family.Application.Shared.Audit;

namespace VanaCosmin.Family.UnitTests.Shared.Audit;

[TestClass]
public class AuditDetailsNamingTests
{
    private static readonly string[] ForbiddenWords = ["password", "key", "token", "payload", "ciphertext", "secret"];

    [TestMethod]
    public void Detail_types_never_have_properties_named_like_secrets()
    {
        var detailTypes = typeof(IAuditDetails).Assembly.GetTypes()
            .Where(t => typeof(IAuditDetails).IsAssignableFrom(t) && !t.IsInterface)
            .ToArray();

        Assert.IsNotEmpty(detailTypes);
        foreach (var type in detailTypes)
        {
            foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                Assert.IsFalse(
                    ForbiddenWords.Any(w => property.Name.Contains(w, StringComparison.OrdinalIgnoreCase)),
                    $"{type.Name}.{property.Name}: audit details must never hold secret material.");
            }
        }
    }
}