using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Common.Configuration;

[TestClass]
public class ConfigValidationTests
{
    [TestMethod]
    [DataRow("*")]
    [DataRow("https://*.example.com")]
    [DataRow("https://app.example.com/")]
    [DataRow("https://app.example.com/path")]
    [DataRow("app.example.com")]
    [DataRow("ftp://app.example.com")]
    public void Cors_rejects_wildcards_and_non_origins(string origin)
    {
        var config = new CorsConfig { AllowedOrigins = ["https://ok.example.com", origin] };

        Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
    }

    [TestMethod]
    public void Cors_accepts_exact_origins()
    {
        new CorsConfig { AllowedOrigins = ["https://app.example.com", "http://localhost:5173"] }.Validate();
        new CorsConfig().Validate();
    }

    [TestMethod]
    public void Frontend_accepts_an_origin_and_builds_links()
    {
        var config = new FrontendConfig { BaseUrl = "https://app.example.com" };

        config.Validate();
        Assert.AreEqual("https://app.example.com/reset-password#userId=1&token=a%2Bb%3D",
            config.Link("/reset-password", [new("userId", "1"), new("token", "a+b=")]).AbsoluteUri);
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("app.example.com")]
    [DataRow("https://app.example.com/")]
    [DataRow("https://app.example.com/path")]
    [DataRow("ftp://app.example.com")]
    public void Frontend_rejects_values_that_are_not_origins(string baseUrl) =>
        Assert.ThrowsExactly<InvalidOperationException>(new FrontendConfig { BaseUrl = baseUrl }.Validate);

    [TestMethod]
    public void Limits_for_large_requests_must_make_sense()
    {
        new RequestLimitsConfig().Validate();

        Assert.ThrowsExactly<InvalidOperationException>(new RequestLimitsConfig { LargeRequestBytes = 1024 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new RequestLimitsConfig { MaxConcurrentLargeRequests = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new RequestLimitsConfig { LargeRequestQueueLimit = -1 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new RequestLimitsConfig { LargeRequestSeconds = 0 }.Validate);
    }

    [TestMethod]
    public void Retention_periods_must_be_at_least_one()
    {
        new AuditConfig().Validate();
        new LoggingConfig().Validate();

        Assert.ThrowsExactly<InvalidOperationException>(new AuditConfig { RetentionMonths = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new AuditConfig { RequestInfoRetentionDays = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new LoggingConfig { RetentionDays = 0 }.Validate);
    }

    [TestMethod]
    public void Jwt_with_all_secrets_is_valid()
    {
        TestConfigs.Jwt().Validate();
    }

    [TestMethod]
    public void Jwt_without_a_secret_fails_with_a_helpful_message()
    {
        var config = TestConfigs.Jwt();
        config.Secret = "";

        var exception = Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
        StringAssert.Contains(exception.Message, "JwtConfig:Secret is missing");
        StringAssert.Contains(exception.Message, "user-secrets");
    }

    [TestMethod]
    public void Jwt_maximum_session_age_cant_be_shorter_than_one_refresh_token()
    {
        var config = TestConfigs.Jwt();
        config.MaximumSessionDays = config.RefreshTokenLifetimeDays - 1;

        Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
    }

    [TestMethod]
    [DataRow(4)]
    [DataRow(16)]
    public void Jwt_access_token_lifetime_must_be_5_to_15_minutes(int minutes)
    {
        var config = TestConfigs.Jwt();
        config.ExpiresIn = minutes;

        Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
    }

    [TestMethod]
    public void Jwt_with_a_short_secret_fails()
    {
        var config = TestConfigs.Jwt();
        config.Secret = "too-short";

        Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
    }

    [TestMethod]
    public void Password_hashing_below_the_owasp_minimum_fails()
    {
        Assert.ThrowsExactly<InvalidOperationException>(new PasswordHashingConfig { MemoryKiB = (19 * 1024) - 1 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new PasswordHashingConfig { Iterations = 1 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new PasswordHashingConfig { Parallelism = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new PasswordHashingConfig { MaxConcurrentHashes = 0 }.Validate);
        new PasswordHashingConfig().Validate();
    }

    [TestMethod]
    public void Password_hashing_may_take_at_most_half_of_the_server_memory()
    {
        var config = new PasswordHashingConfig { MemoryKiB = 64 * 1024, MaxConcurrentHashes = 4 };
        const long MiB = 1024 * 1024;

        config.ValidateAgainstMemory(512 * MiB);
        config.ValidateAgainstMemory(0);
        var exception = Assert.ThrowsExactly<InvalidOperationException>(() => config.ValidateAgainstMemory(511 * MiB));
        StringAssert.Contains(exception.Message, "MaxConcurrentHashes");
    }

    [TestMethod]
    public void New_accounts_need_email_confirmation_by_default_and_sign_in_requires_it()
    {
        var options = new Microsoft.AspNetCore.Identity.IdentityOptions();

        VanaCosmin.Family.Application.Authentication.Services.IdentityPolicy.Configure(options);

        Assert.IsFalse(new RegistrationConfig().AutoConfirmEmail);
        Assert.IsTrue(options.SignIn.RequireConfirmedEmail);
    }

    [TestMethod]
    public void Auto_confirming_emails_is_only_allowed_in_development()
    {
        new RegistrationConfig().Validate(allowAutoConfirm: false);
        new RegistrationConfig { AutoConfirmEmail = true }.Validate(allowAutoConfirm: true);

        Assert.ThrowsExactly<InvalidOperationException>(() =>
            new RegistrationConfig { AutoConfirmEmail = true }.Validate(allowAutoConfirm: false));
    }

    [TestMethod]
    public void Smtp_with_a_user_name_needs_the_password_from_the_secrets()
    {
        var config = new EmailConfig
        {
            DeliveryMethod = EmailDeliveryMethod.Smtp,
            SenderAddress = "no-reply@example.com",
            Host = "smtp-relay.brevo.com",
            UserName = "login@smtp-brevo.com",
        };

        var exception = Assert.ThrowsExactly<InvalidOperationException>(config.Validate);
        StringAssert.Contains(exception.Message, "EmailConfig:Password");

        config.Password = "smtp-key";
        config.Validate();
    }

    [TestMethod]
    public void The_confirmation_resend_interval_must_be_positive()
    {
        new RateLimitConfig().Validate();
        Assert.AreEqual(60, new RateLimitConfig().ConfirmationResendSeconds);
        Assert.ThrowsExactly<InvalidOperationException>(new RateLimitConfig { ConfirmationResendSeconds = 0 }.Validate);
    }

    [TestMethod]
    public void Email_limits_and_the_hashing_queue_are_validated()
    {
        new EmailLimitsConfig().Validate();
        new PasswordHashingConfig { QueueLimit = 0 }.Validate();
        Assert.ThrowsExactly<InvalidOperationException>(new PasswordHashingConfig { QueueLimit = -1 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new EmailLimitsConfig { DailyLimit = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new EmailLimitsConfig { InvitationsPerUserPerHour = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new EmailLimitsConfig { EmailChangesPerUserPerHour = 0 }.Validate);
        Assert.ThrowsExactly<InvalidOperationException>(new EmailLimitsConfig { NotificationsPerUserPerHour = 0 }.Validate);
    }
}