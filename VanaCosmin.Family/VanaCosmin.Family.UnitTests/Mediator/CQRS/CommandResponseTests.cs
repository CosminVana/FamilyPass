using FluentValidation.Results;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.UnitTests.Mediator.CQRS;

[TestClass]
public class CommandResponseTests
{
    [TestMethod]
    public void Ok_is_valid_without_errors()
    {
        var response = CommandResponse.Ok();

        Assert.IsTrue(response.IsValid);
        Assert.IsNull(response.Errors);
    }

    [TestMethod]
    public void Generic_ok_carries_result()
    {
        var response = CommandResponse<int>.Ok(42);

        Assert.IsTrue(response.IsValid);
        Assert.AreEqual(42, response.Result);
    }

    [TestMethod]
    public void Failed_with_message_stores_it_under_the_empty_key()
    {
        var response = CommandResponse.Failed("boom");

        Assert.IsFalse(response.IsValid);
        CollectionAssert.AreEqual(new[] { "boom" }, response.Errors[""]);
    }

    [TestMethod]
    public void Failed_with_validation_failures_groups_by_property()
    {
        var response = CommandResponse<string>.Failed(
        [
            new ValidationFailure("Email", "required"),
            new ValidationFailure("Email", "invalid"),
            new ValidationFailure("Password", "required"),
        ]);

        Assert.IsFalse(response.IsValid);
        Assert.IsNull(response.Result);
        CollectionAssert.AreEqual(new[] { "required", "invalid" }, response.Errors["Email"]);
        CollectionAssert.AreEqual(new[] { "required" }, response.Errors["Password"]);
    }

    [TestMethod]
    public void Exception_details_are_only_included_when_requested()
    {
        var exception = new InvalidOperationException("secret detail");

        var hidden = CommandResponse<ExceptionDetail>.Failed(exception, includeDetails: false);
        var shown = CommandResponse<ExceptionDetail>.Failed(exception, includeDetails: true);

        Assert.IsNull(hidden.Result);
        Assert.IsFalse(hidden.IsValid);
        Assert.IsFalse(hidden.Errors[""].Single().Contains("secret detail"));
        Assert.AreEqual(nameof(InvalidOperationException), shown.Result?.ExceptionType);
    }
}