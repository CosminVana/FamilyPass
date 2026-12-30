using VanaCosmin.Family.Application.Users.Queries.GetUserDeletionPreview;

namespace VanaCosmin.Family.UnitTests.Users.Queries.GetUserDeletionPreview;

[TestClass]
public sealed class GetUserDeletionPreviewQueryValidatorTests
{
    [TestMethod]
    [DataRow("ana@example.com", true)]
    [DataRow("", false)]
    [DataRow("ana", false)]
    public void Only_an_email_address_is_accepted(string email, bool valid) =>
        Assert.AreEqual(valid, new GetUserDeletionPreviewQueryValidator().Validate(new GetUserDeletionPreviewQuery { Email = email }).IsValid);
}