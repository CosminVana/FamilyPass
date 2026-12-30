using System.Text.Json;
using VanaCosmin.Family.Application.Activity;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.UnitTests.Activity;

[TestClass]
public sealed class ActivityCategoriesTests
{
    [TestMethod]
    public void Every_audit_action_has_a_category()
    {
        foreach (var action in Enum.GetValues<AuditAction>())
            Assert.IsTrue(Enum.IsDefined(ActivityCategories.Of(action)), $"{action} has no category.");
    }

    [TestMethod]
    public void Every_listed_action_has_a_description_in_the_web_app()
    {
        var translations = FindTranslations();
        using var document = JsonDocument.Parse(File.ReadAllText(translations.FullName));
        var keys = document.RootElement.EnumerateObject().Select(p => p.Name).ToHashSet();

        var missing = Enum.GetValues<AuditAction>()
            .Where(a => ActivityCategories.Of(a) != ActivityCategory.None && !keys.Contains($"activity_{a}"))
            .ToList();

        Assert.IsEmpty(missing, $"Add to {translations.Name}: {string.Join(", ", missing.Select(a => $"activity_{a}"))}");
    }

    private static FileInfo FindTranslations()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = new FileInfo(Path.Combine(dir.FullName, "VanaCosmin.Family.FE", "src", "locales", "en", "translation.json"));
            if (candidate.Exists)
                return candidate;
        }
        throw new InvalidOperationException("The web app's translation file wasn't found.");
    }

    [TestMethod]
    public void A_filter_narrows_the_scope_to_one_category()
    {
        var signIns = ActivityCategories.Actions(ActivityCategories.Account, "signins")!;

        CollectionAssert.Contains(signIns, AuditAction.NewDeviceLogin);
        CollectionAssert.DoesNotContain(signIns, AuditAction.AuthKeyFailed);
        CollectionAssert.Contains(ActivityCategories.Actions(ActivityCategories.Account, null)!, AuditAction.AuthKeyFailed);
        CollectionAssert.DoesNotContain(ActivityCategories.Actions(ActivityCategories.Account, null)!, AuditAction.ItemUpdated);
        CollectionAssert.DoesNotContain(ActivityCategories.Actions(ActivityCategories.Account, null)!, AuditAction.UserLookup);
    }

    [TestMethod]
    public void A_filter_of_another_scope_is_refused()
    {
        Assert.IsNull(ActivityCategories.Actions(ActivityCategories.Account, "items"));
        Assert.IsNull(ActivityCategories.Actions(ActivityCategories.Family, "signIns"));
        Assert.IsFalse(ActivityCategories.IsFilter(ActivityCategories.Family, "none"));
        Assert.IsTrue(ActivityCategories.IsFilter(ActivityCategories.Family, ""));
    }
}