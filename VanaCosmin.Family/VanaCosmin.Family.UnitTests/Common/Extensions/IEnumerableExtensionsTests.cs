using VanaCosmin.Family.Common.Extensions;

namespace VanaCosmin.Family.UnitTests.Common.Extensions;

[TestClass]
public class IEnumerableExtensionsTests
{
    private sealed record Row(int Id, string Name);

    [TestMethod]
    public void NotIn_returns_source_items_missing_from_destination()
    {
        Row[] source = [new(1, "a"), new(2, "b"), new(3, "c")];
        Row[] destination = [new(2, "other"), new(4, "d")];

        var result = source.NotIn(destination, r => r.Id).Select(r => r.Id).ToArray();

        CollectionAssert.AreEqual(new[] { 1, 3 }, result);
    }

    [TestMethod]
    public void NotIn_with_empty_destination_returns_everything()
    {
        int[] source = [1, 2, 3];

        CollectionAssert.AreEqual(source, source.NotIn([], x => x).ToArray());
    }

    [TestMethod]
    public void NotIn_with_different_types_uses_both_key_selectors()
    {
        Guid[] ids = [Guid.NewGuid(), Guid.NewGuid()];
        Row[] source = [new(1, ids[0].ToString()), new(2, ids[1].ToString())];

        var result = source.NotIn([ids[1]], r => r.Name, g => g.ToString()).ToArray();

        Assert.HasCount(1, result);
        Assert.AreEqual(1, result[0].Id);
    }
}