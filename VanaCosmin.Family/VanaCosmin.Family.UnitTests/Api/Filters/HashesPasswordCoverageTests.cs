using System.Reflection;
using System.Text.RegularExpressions;
using VanaCosmin.Family.Api.Controllers;
using VanaCosmin.Family.Api.Filters;

namespace VanaCosmin.Family.UnitTests.Api.Filters;

[TestClass]
public sealed partial class HashesPasswordCoverageTests
{
    private static readonly Dictionary<string, string> ActionsByHandler = new()
    {
        ["ChangePasswordCommandHandler"] = "ChangePassword",
        ["ConfirmEmailCommandHandler"] = "ConfirmEmail",
        ["ResetPasswordCommandHandler"] = "ResetPassword",
        ["StepUpCommandHandler"] = "StepUp",
        ["UserLoginCommandHandler"] = "Login",
        ["UserRegistrationCommandHandler"] = "Register",
    };

    [GeneratedRegex(@"\.(CheckPasswordAsync|ChangePasswordAsync|AddPasswordAsync|ResetPasswordAsync|HashPassword|VerifyHashedPassword)\(")]
    private static partial Regex HashingCall();

    private static DirectoryInfo ApplicationSource()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = new DirectoryInfo(Path.Combine(dir.FullName, "VanaCosmin.Family.Application"));
            if (candidate.Exists && candidate.GetFiles("*.csproj").Length > 0)
                return candidate;
        }
        throw new InvalidOperationException("The Application source folder wasn't found.");
    }

    [TestMethod]
    public void Every_handler_that_hashes_a_password_is_listed()
    {
        var hashing = ApplicationSource().EnumerateFiles("*.cs", SearchOption.AllDirectories)
            .Where(f => HashingCall().IsMatch(File.ReadAllText(f.FullName)))
            .Select(f => Path.GetFileNameWithoutExtension(f.Name))
            .Order(StringComparer.Ordinal)
            .ToArray();

        CollectionAssert.AreEqual(ActionsByHandler.Keys.Order(StringComparer.Ordinal).ToArray(), hashing);
    }

    [TestMethod]
    public void Their_endpoints_wait_in_the_hashing_queue()
    {
        var marked = typeof(AuthController).Assembly.GetTypes()
            .SelectMany(t => t.GetMethods())
            .Where(m => m.GetCustomAttribute<HashesPasswordAttribute>() is not null)
            .Select(m => m.Name)
            .Order(StringComparer.Ordinal)
            .ToArray();

        CollectionAssert.AreEqual(ActionsByHandler.Values.Order(StringComparer.Ordinal).ToArray(), marked);
    }
}