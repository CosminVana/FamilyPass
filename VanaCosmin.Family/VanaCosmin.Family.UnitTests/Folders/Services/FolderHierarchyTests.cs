using VanaCosmin.Family.Application.Folders.Services;

namespace VanaCosmin.Family.UnitTests.Folders.Services;

[TestClass]
public class FolderHierarchyTests
{
    private static readonly Guid Root = Guid.NewGuid();
    private static readonly Guid A = Guid.NewGuid();
    private static readonly Guid B = Guid.NewGuid();
    private static readonly Guid C = Guid.NewGuid();
    private static readonly Guid D = Guid.NewGuid();

    private static readonly Dictionary<Guid, Guid?> Tree = new()
    {
        [Root] = null,
        [A] = Root,
        [B] = A,
        [C] = B,
        [D] = Root,
    };

    [TestMethod]
    public void The_path_runs_from_the_folder_to_the_top()
    {
        CollectionAssert.AreEqual(new[] { C, B, A, Root }, FolderHierarchy.PathToRoot(Tree, C));
        CollectionAssert.AreEqual(new[] { Root }, FolderHierarchy.PathToRoot(Tree, Root));
        Assert.AreEqual(0, FolderHierarchy.PathToRoot(Tree, Guid.NewGuid()).Count, "an unknown folder has no path");
    }

    [TestMethod]
    public void A_folder_cannot_go_under_itself()
    {
        Assert.IsTrue(FolderHierarchy.CreatesCycle(Tree, A, A));
    }

    [TestMethod]
    public void A_folder_cannot_go_under_its_direct_child()
    {
        Assert.IsTrue(FolderHierarchy.CreatesCycle(Tree, A, B));
    }

    [TestMethod]
    public void A_folder_cannot_go_under_a_deep_descendant()
    {
        Assert.IsTrue(FolderHierarchy.CreatesCycle(Tree, Root, C));
        Assert.IsTrue(FolderHierarchy.CreatesCycle(Tree, A, C));
    }

    [TestMethod]
    public void Moving_into_another_branch_or_up_is_fine()
    {
        Assert.IsFalse(FolderHierarchy.CreatesCycle(Tree, B, D));
        Assert.IsFalse(FolderHierarchy.CreatesCycle(Tree, C, Root));
        Assert.IsFalse(FolderHierarchy.CreatesCycle(Tree, D, C), "a sibling branch is not a descendant");
    }

    [TestMethod]
    public void A_cycle_already_in_the_data_does_not_loop_forever()
    {
        var x = Guid.NewGuid();
        var y = Guid.NewGuid();
        var broken = new Dictionary<Guid, Guid?> { [x] = y, [y] = x, [A] = null };

        CollectionAssert.AreEqual(new[] { x, y }, FolderHierarchy.PathToRoot(broken, x));
        Assert.IsFalse(FolderHierarchy.CreatesCycle(broken, A, x));
        Assert.IsTrue(FolderHierarchy.CreatesCycle(broken, y, x));
    }
}