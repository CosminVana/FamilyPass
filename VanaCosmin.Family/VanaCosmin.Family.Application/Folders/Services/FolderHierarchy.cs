namespace VanaCosmin.Family.Application.Folders.Services;

public static class FolderHierarchy
{
    public static List<Guid> PathToRoot(IReadOnlyDictionary<Guid, Guid?> parents, Guid folderId)
    {
        var path = new List<Guid>();
        var seen = new HashSet<Guid>();
        Guid? current = folderId;
        while (current is { } id && parents.ContainsKey(id) && seen.Add(id))
        {
            path.Add(id);
            current = parents[id];
        }
        return path;
    }

    public static bool CreatesCycle(IReadOnlyDictionary<Guid, Guid?> parents, Guid folderId, Guid newParentId) =>
        newParentId == folderId || PathToRoot(parents, newParentId).Contains(folderId);
}