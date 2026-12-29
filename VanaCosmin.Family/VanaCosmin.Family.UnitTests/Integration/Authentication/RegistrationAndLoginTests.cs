using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Infrastructure.Services;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class RegistrationAndLoginTests : IDisposable
{
    private const string Email = TestRegistration.Email;
    private const string Password = TestRegistration.LoginPassword;

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly UnknownAccountLockout _unknownAccounts;
    private StubHttpMessageHandler _hibp = StubHttpMessageHandler.Returning("");

    public RegistrationAndLoginTests()
    {
        _context = _factory.CreateContext();
        _unknownAccounts = new UnknownAccountLockout(new MemoryCache(new MemoryCacheOptions()), _time);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private UserManager<ApplicationUser> UserManager()
    {
        var httpClientFactory = Substitute.For<IHttpClientFactory>();
        httpClientFactory.CreateClient(BreachedPasswordCheck.HttpClientName)
            .Returns(_ => new HttpClient(_hibp, false) { BaseAddress = new Uri("https://hibp.test/") });
        var breached = new PwnedPasswordValidator<ApplicationUser>(httpClientFactory, new BreachedPasswordConfig(),
            NullLogger<PwnedPasswordValidator<ApplicationUser>>.Instance);

        return UserManagerFactory.Create(_context, [breached]);
    }

    private void UseBreachedPassword(string password)
    {
        var sha1 = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(password)));
        _hibp = new StubHttpMessageHandler(_ => new HttpResponseMessage { Content = new StringContent($"{sha1[5..]}:9001") });
    }

    private UserRegistrationCommandHandler Handler(bool autoConfirmEmail = true) =>
        new(UserManager(), _context,
            new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time),
            _email, new EmailConfirmationService(UserManager(), _email, new FrontendConfig { BaseUrl = "https://app.test" }),
            new UnconfirmedAccountRemover(UserManager(), _context),
            new RegistrationConfig { AutoConfirmEmail = autoConfirmEmail }, TestServerKey.Protector, _time);

    private Task<CommandResponse> Register(UserRegistrationCommand command) =>
        Handler().Handle(command, CancellationToken.None);

    private Task<CommandResponse> Register(string password = Password) =>
        Register(TestRegistration.Command(loginPassword: password));

    private Task<CommandResponse<AuthenticationResultDto>> Login(string password, string email = Email) =>
        new UserLoginCommandHandler(UserManager(), new TokenService(TestConfigs.Jwt(), TimeProvider.System),
                new RefreshTokenService(TestConfigs.Jwt(), Substitute.For<IRequestInfoService>(), TimeProvider.System), _context,
                new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time),
                _email, Substitute.For<IRequestInfoService>(), _time, _unknownAccounts)
            .Handle(new UserLoginCommand { Email = email, Password = password }, CancellationToken.None);

    private async Task AssertNothingWasCreated()
    {
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(0, await fresh.Users.CountAsync());
        Assert.AreEqual(0, await fresh.UserRoles.CountAsync());
        Assert.AreEqual(0, await fresh.UserKeys.CountAsync());
        Assert.AreEqual(0, await fresh.Vaults.CountAsync());
        Assert.AreEqual(0, await fresh.VaultMembers.CountAsync());
        Assert.AreEqual(0, await fresh.AuditLogs.CountAsync());
    }

    [TestMethod]
    public async Task Registration_creates_the_user_keys_personal_vault_and_membership()
    {
        var command = TestRegistration.Command();
        var bundle = command.KeyBundle;

        var response = await Register(command);

        Assert.IsTrue(response.IsValid);
        await using var fresh = _factory.CreateContext();
        var user = await fresh.Users.SingleAsync();
        Assert.AreEqual(bundle.UserId, user.Id);
        Assert.AreEqual(Email, user.Email);
        StringAssert.StartsWith(user.PasswordHash, "$argon2id$");
        Assert.IsTrue(user.EmailConfirmed, "AutoConfirmEmail is on in this test");
        Assert.IsTrue(user.LockoutEnabled);
        Assert.AreEqual(Roles.User, (await fresh.UserRoles.Include(r => r.Role).SingleAsync()).Role.Name);

        var keys = await fresh.UserKeys.SingleAsync();
        Assert.AreEqual(user.Id, keys.UserId);
        Assert.AreEqual(KdfAlgorithm.Argon2id, keys.KdfAlgorithm);
        CollectionAssert.AreEqual(bundle.KdfSalt, keys.KdfSalt);
        Assert.AreEqual(bundle.KdfMemoryKiB, keys.KdfMemoryKiB);
        Assert.AreEqual(bundle.KdfIterations, keys.KdfIterations);
        CollectionAssert.AreEqual(bundle.EncryptedAccountKey, TestServerKey.Unprotect(bundle.UserId, keys.EncryptedAccountKey));
        CollectionAssert.AreEqual(SHA256.HashData(command.AuthKey), keys.AccountKeyAuthHash);
        Assert.AreEqual(1, keys.AccountKeyVersion);
        Assert.AreEqual(1, keys.MasterPasswordVersion);
        CollectionAssert.AreEqual(bundle.PublicEncryptionKey, keys.PublicEncryptionKey);
        CollectionAssert.AreEqual(bundle.PublicSigningKey, keys.PublicSigningKey);
        CollectionAssert.AreEqual(bundle.PublicKeySignature, keys.PublicKeySignature);
        CollectionAssert.AreEqual(bundle.EncryptedPrivateEncryptionKey, keys.EncryptedPrivateEncryptionKey);
        CollectionAssert.AreEqual(bundle.EncryptedPrivateSigningKey, keys.EncryptedPrivateSigningKey);
        CollectionAssert.AreEqual(bundle.EncryptedContacts, keys.EncryptedContacts);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, keys.UpdatedAt);
        Assert.IsNotEmpty(keys.RowVersion);

        var vault = await fresh.Vaults.SingleAsync();
        Assert.AreEqual(bundle.PersonalVault.Id, vault.Id);
        Assert.AreEqual(VaultType.Personal, vault.Type);
        Assert.AreEqual(user.Id, vault.OwnerUserId);
        Assert.IsNull(vault.OwnerFamilyId);
        CollectionAssert.AreEqual(bundle.PersonalVault.EncryptedMetadata, vault.EncryptedMetadata);
        CollectionAssert.AreEqual(bundle.PersonalVault.EncryptedRoster, vault.EncryptedRoster);
        Assert.AreEqual(1, vault.RosterVersion);
        Assert.AreEqual(1, vault.CurrentKeyVersion);
        Assert.IsFalse(vault.RotationPending);

        var member = await fresh.VaultMembers.SingleAsync();
        Assert.AreEqual(vault.Id, member.VaultId);
        Assert.AreEqual(user.Id, member.UserId);
        Assert.AreEqual(VaultPermission.Manage, member.Permission);
        Assert.AreEqual(VaultMemberStatus.Active, member.Status);
        Assert.AreEqual(WrapType.AccountKey, member.WrapType);
        Assert.AreEqual(1, member.KeyVersion);
        Assert.AreEqual(user.Id, member.InvitedByUserId);
        CollectionAssert.AreEqual(bundle.PersonalVault.EncryptedVaultKey, member.EncryptedVaultKey);
        Assert.IsNull(member.GrantedByUserId);
        Assert.IsNull(member.ExpiresAt);

        var audit = await fresh.AuditLogs.SingleAsync();
        Assert.AreEqual(AuditAction.UserRegistered, audit.Action);
        Assert.AreEqual(AuditTargetType.User, audit.TargetType);
        Assert.AreEqual(user.Id, audit.TargetId);
        Assert.AreEqual(user.Id, audit.ActorUserId);
        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task A_failure_after_the_user_was_created_rolls_everything_back()
    {
        _context.Roles.Remove(await _context.Roles.SingleAsync(r => r.Name == Roles.User));
        await _context.SaveChangesAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(() => Register());

        await AssertNothingWasCreated();
    }

    [TestMethod]
    public async Task A_database_failure_while_saving_the_keys_rolls_back_the_identity_user()
    {
        await _context.Database.ExecuteSqlRawAsync(
            "CREATE TRIGGER FailMembers BEFORE INSERT ON VaultMembers BEGIN SELECT RAISE(ABORT, 'test failure'); END;");

        await Assert.ThrowsAsync<DbUpdateException>(() => Register());

        await AssertNothingWasCreated();
    }

    [TestMethod]
    public async Task Login_works_right_after_registration_when_auto_confirm_is_on()
    {
        Assert.IsTrue((await Register()).IsValid);

        var response = await Login(Password);

        Assert.IsTrue(response.IsValid);
        Assert.IsFalse(string.IsNullOrEmpty(response.Result?.Token.AccessToken));
    }

    [TestMethod]
    public async Task Unconfirmed_email_cannot_sign_in_when_auto_confirm_is_off()
    {
        await Handler(autoConfirmEmail: false).Handle(TestRegistration.Command(), CancellationToken.None);

        var response = await Login(Password);

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(UserLoginCommandHandler.EmailNotConfirmed, response.Errors[UserLoginCommandHandler.EmailNotConfirmedKey].Single());
    }

    [TestMethod]
    public async Task The_unconfirmed_error_is_only_given_after_the_password_was_verified()
    {
        await Handler(autoConfirmEmail: false).Handle(TestRegistration.Command(), CancellationToken.None);

        var response = await Login("a different wrong password");

        Assert.IsFalse(response.IsValid);
        Assert.IsFalse(response.Errors.ContainsKey(UserLoginCommandHandler.EmailNotConfirmedKey));
        Assert.AreEqual(UserLoginCommandHandler.InvalidCredentials, response.Errors[string.Empty].Single());
    }

    [TestMethod]
    public async Task Registration_sends_one_confirmation_email_with_a_link_when_auto_confirm_is_off()
    {
        EmailMessage? sent = null;
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => sent = call.Arg<EmailMessage>());

        var response = await Handler(autoConfirmEmail: false).Handle(TestRegistration.Command(), CancellationToken.None);

        Assert.IsTrue(response.IsValid);
        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
        Assert.AreEqual(Email, sent!.To);
        StringAssert.Contains(sent.TextBody, "https://app.test/confirm-email?userId=");
        StringAssert.Contains(sent.TextBody, "&token=");
        await using var fresh = _factory.CreateContext();
        Assert.IsFalse((await fresh.Users.SingleAsync()).EmailConfirmed);
    }

    [TestMethod]
    public async Task Registration_with_a_breached_password_fails_on_the_login_password_field()
    {
        UseBreachedPassword("password1234");

        var response = await Register("password1234");

        Assert.IsFalse(response.IsValid);
        StringAssert.Contains(response.Errors[nameof(UserRegistrationCommand.LoginPassword)].Single(), "data breach");
        await AssertNothingWasCreated();
    }

    [TestMethod]
    public async Task Identity_policy_rejects_an_eleven_character_password()
    {
        var response = await Register("12345678901");

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(UserRegistrationCommand.LoginPassword)));
        await AssertNothingWasCreated();
    }

    [TestMethod]
    public async Task Duplicate_email_returns_success_and_emails_the_existing_owner()
    {
        await Register();
        _context.ChangeTracker.Clear();

        var response = await Register(TestRegistration.Command(loginPassword: "another long passphrase"));

        Assert.IsTrue(response.IsValid);
        var expected = EmailTemplates.AlreadyRegistered(Email);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email && m.Subject == expected.Subject));
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(1, await fresh.Users.CountAsync());
        Assert.AreEqual(1, await fresh.UserKeys.CountAsync());
        Assert.AreEqual(1, await fresh.Vaults.CountAsync());
    }

    [TestMethod]
    public async Task Duplicate_email_matches_case_insensitively()
    {
        await Register();
        _context.ChangeTracker.Clear();

        var response = await Register(TestRegistration.Command(email: "ANA@example.com"));

        Assert.IsTrue(response.IsValid);
        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
        Assert.AreEqual(1, await _context.Users.CountAsync());
    }

    [TestMethod]
    public async Task Duplicate_email_with_a_breached_password_fails_like_a_new_registration()
    {
        await Register();
        _context.ChangeTracker.Clear();
        UseBreachedPassword("password1234");

        var response = await Register("password1234");

        Assert.IsFalse(response.IsValid);
        StringAssert.Contains(response.Errors[nameof(UserRegistrationCommand.LoginPassword)].Single(), "data breach");
        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task A_taken_user_id_is_rejected()
    {
        var first = TestRegistration.Command();
        await Register(first);
        _context.ChangeTracker.Clear();

        var response = await Register(TestRegistration.Command(email: "other@example.com", userId: first.KeyBundle.UserId));

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(UserRegistrationCommandHandler.IdTaken, response.Errors[""].Single());
        Assert.AreEqual(1, await _context.Users.CountAsync());
    }

    [TestMethod]
    public async Task A_taken_vault_id_is_rejected()
    {
        var first = TestRegistration.Command();
        await Register(first);
        _context.ChangeTracker.Clear();

        var response = await Register(TestRegistration.Command(email: "other@example.com", vaultId: first.KeyBundle.PersonalVault.Id));

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(UserRegistrationCommandHandler.IdTaken, response.Errors[""].Single());
        Assert.AreEqual(1, await _context.Users.CountAsync());
    }

    [TestMethod]
    public async Task Five_wrong_passwords_lock_the_account_for_15_minutes()
    {
        await Register();

        for (var attempt = 1; attempt <= 4; attempt++)
            Assert.AreEqual(UserLoginCommandHandler.InvalidCredentials, (await Login("wrong password")).Errors![""].Single());

        Assert.AreEqual(UserLoginCommandHandler.LockedOut, (await Login("wrong password")).Errors![UserLoginCommandHandler.LockedOutKey].Single());

        var sixth = await Login(Password);
        Assert.IsFalse(sixth.IsValid);
        Assert.AreEqual(UserLoginCommandHandler.LockedOut, sixth.Errors[UserLoginCommandHandler.LockedOutKey].Single());

        var user = await _context.Users.AsNoTracking().SingleAsync();
        var remaining = user.LockoutEnd!.Value - DateTimeOffset.UtcNow;
        Assert.IsTrue(remaining > TimeSpan.FromMinutes(14) && remaining <= TimeSpan.FromMinutes(15));
    }

    [TestMethod]
    public async Task An_unknown_email_gets_the_same_answers_and_lockout_as_a_real_account()
    {
        const string Unknown = "nobody@example.com";

        for (var attempt = 1; attempt <= 4; attempt++)
        {
            var response = await Login("wrong password", Unknown);
            Assert.AreEqual(UserLoginCommandHandler.InvalidCredentials, response.Errors![""].Single());
        }

        Assert.AreEqual(UserLoginCommandHandler.LockedOut, (await Login("wrong password", Unknown)).Errors![UserLoginCommandHandler.LockedOutKey].Single());
        Assert.AreEqual(UserLoginCommandHandler.LockedOut, (await Login("wrong password", "NOBODY@example.com ")).Errors![UserLoginCommandHandler.LockedOutKey].Single());

        _time.Advance(IdentityPolicy.LockoutDuration + TimeSpan.FromSeconds(1));
        Assert.AreEqual(UserLoginCommandHandler.InvalidCredentials, (await Login("wrong password", Unknown)).Errors![""].Single());
    }

    [TestMethod]
    public async Task Successful_login_resets_the_failure_count()
    {
        await Register();
        for (var attempt = 1; attempt <= 4; attempt++)
            await Login("wrong password");

        Assert.IsTrue((await Login(Password)).IsValid);
        Assert.AreEqual(UserLoginCommandHandler.InvalidCredentials, (await Login("wrong password")).Errors![""].Single());
    }

    [TestMethod]
    public async Task Legacy_pbkdf2_hash_is_rehashed_with_argon2id_on_login()
    {
        var legacyManager = UserManagerFactory.Create(_context, passwordHasher: new PasswordHasher<ApplicationUser>());
        await legacyManager.CreateAsync(new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = true }, Password);
        StringAssert.StartsWith((await _context.Users.AsNoTracking().SingleAsync()).PasswordHash, "AQAAAA");

        Assert.IsTrue((await Login(Password)).IsValid);

        StringAssert.StartsWith((await _context.Users.AsNoTracking().SingleAsync()).PasswordHash, "$argon2id$");
    }

    private Task<CommandResponse> RegisterUnconfirmed(UserRegistrationCommand command) =>
        Handler(autoConfirmEmail: false).Handle(command, CancellationToken.None);

    [TestMethod]
    public async Task A_new_registration_replaces_an_unconfirmed_one_completely()
    {
        var first = TestRegistration.Command(loginPassword: "another long passphrase");
        var second = TestRegistration.Command(email: "ANA@example.com");
        await RegisterUnconfirmed(first);
        _context.ChangeTracker.Clear();

        var response = await RegisterUnconfirmed(second);

        Assert.IsTrue(response.IsValid);
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(second.KeyBundle.UserId, (await fresh.Users.SingleAsync()).Id);
        Assert.AreEqual(second.KeyBundle.UserId, (await fresh.UserKeys.SingleAsync()).UserId);
        Assert.AreEqual(second.KeyBundle.UserId, (await fresh.UserRoles.SingleAsync()).UserId);
        Assert.AreEqual(second.KeyBundle.PersonalVault.Id, (await fresh.Vaults.SingleAsync()).Id);
        Assert.AreEqual(second.KeyBundle.UserId, (await fresh.VaultMembers.SingleAsync()).UserId);
        var confirmation = EmailTemplates.ConfirmEmail(Email, new Uri("https://app.test"));
        _email.Received(2).Enqueue(Arg.Is<EmailMessage>(m => m.Subject == confirmation.Subject));
    }

    [TestMethod]
    public async Task A_repeated_registration_with_the_same_ids_replaces_the_unconfirmed_one()
    {
        var command = TestRegistration.Command();
        await RegisterUnconfirmed(command);
        _context.ChangeTracker.Clear();

        Assert.IsTrue((await RegisterUnconfirmed(command)).IsValid);

        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(command.KeyBundle.UserId, (await fresh.Users.SingleAsync()).Id);
    }

    [TestMethod]
    public async Task A_refused_registration_leaves_the_unconfirmed_one_in_place()
    {
        var first = TestRegistration.Command();
        await RegisterUnconfirmed(first);
        _context.ChangeTracker.Clear();
        UseBreachedPassword("password1234");

        var response = await RegisterUnconfirmed(TestRegistration.Command(loginPassword: "password1234"));

        Assert.IsFalse(response.IsValid);
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(first.KeyBundle.UserId, (await fresh.Users.SingleAsync()).Id);
        Assert.AreEqual(1, await fresh.Vaults.CountAsync());
        Assert.AreEqual(1, await fresh.VaultMembers.CountAsync());
        Assert.AreEqual(1, await fresh.UserKeys.CountAsync());
    }
}