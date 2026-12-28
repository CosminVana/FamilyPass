using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Services;

[TestClass]
public class PwnedPasswordValidatorTests
{
    private sealed class User;

    private const string Password = "password1234";
    private static readonly string Sha1 = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(Password)));

    private static (PwnedPasswordValidator<User> Validator, StubHttpMessageHandler Handler) Create(
        StubHttpMessageHandler handler, bool enabled = true)
    {
        var factory = Substitute.For<IHttpClientFactory>();
        factory.CreateClient(BreachedPasswordCheck.HttpClientName)
            .Returns(_ => new HttpClient(handler, disposeHandler: false) { BaseAddress = new Uri("https://hibp.test/") });

        var validator = new PwnedPasswordValidator<User>(factory, new BreachedPasswordConfig { Enabled = enabled },
            NullLogger<PwnedPasswordValidator<User>>.Instance);
        return (validator, handler);
    }

    private static Task<IdentityResult> Validate(PwnedPasswordValidator<User> validator, string password = Password) =>
        validator.ValidateAsync(null!, new User(), password);

    [TestMethod]
    public async Task Breached_password_is_rejected_and_only_the_hash_prefix_is_sent()
    {
        var (validator, handler) = Create(StubHttpMessageHandler.Returning($"0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n{Sha1[5..]}:4087\r\n"));

        var result = await Validate(validator);

        Assert.IsFalse(result.Succeeded);
        Assert.AreEqual(BreachedPasswordCheck.ErrorCode, result.Errors.Single().Code);
        var request = handler.Requests.Single();
        Assert.AreEqual($"https://hibp.test/range/{Sha1[..5]}", request.RequestUri!.ToString());
        Assert.AreEqual("true", request.Headers.GetValues("Add-Padding").Single());
    }

    [TestMethod]
    public async Task Unknown_password_is_accepted()
    {
        var (validator, _) = Create(StubHttpMessageHandler.Returning("0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n"));

        Assert.IsTrue((await Validate(validator)).Succeeded);
    }

    [TestMethod]
    public async Task Padding_entry_with_count_zero_is_not_a_breach()
    {
        var (validator, _) = Create(StubHttpMessageHandler.Returning($"{Sha1[5..]}:0\r\n"));

        Assert.IsTrue((await Validate(validator)).Succeeded);
    }

    [TestMethod]
    public async Task Unreachable_api_fails_open()
    {
        var (unreachable, _) = Create(StubHttpMessageHandler.Throwing(new HttpRequestException("down")));
        var (serverError, _) = Create(StubHttpMessageHandler.Returning("", HttpStatusCode.ServiceUnavailable));
        var (timeout, _) = Create(StubHttpMessageHandler.Throwing(new TaskCanceledException()));

        Assert.IsTrue((await Validate(unreachable)).Succeeded);
        Assert.IsTrue((await Validate(serverError)).Succeeded);
        Assert.IsTrue((await Validate(timeout)).Succeeded);
    }

    [TestMethod]
    public async Task Disabled_check_makes_no_request()
    {
        var (validator, handler) = Create(StubHttpMessageHandler.Returning($"{Sha1[5..]}:10"), enabled: false);

        Assert.IsTrue((await Validate(validator)).Succeeded);
        Assert.IsEmpty(handler.Requests);
    }
}