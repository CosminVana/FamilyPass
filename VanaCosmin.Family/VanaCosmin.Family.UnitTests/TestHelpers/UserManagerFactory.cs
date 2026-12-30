using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Infrastructure.Services;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class UserManagerFactory
{
    public static readonly PasswordHashingConfig FastHashing = new()
    {
        MemoryKiB = PasswordHashingConfig.MinimumMemoryKiB,
        Iterations = PasswordHashingConfig.MinimumIterations,
        Parallelism = 1,
    };

    public static UserManager<ApplicationUser> Create(
        ApplicationDbContext context,
        IEnumerable<IPasswordValidator<ApplicationUser>>? extraPasswordValidators = null,
        Action<IdentityOptions>? configure = null,
        IPasswordHasher<ApplicationUser>? passwordHasher = null)
    {
        var options = new IdentityOptions();
        IdentityPolicy.Configure(options);
        configure?.Invoke(options);

        options.Tokens.ProviderMap[TokenOptions.DefaultProvider] = new TokenProviderDescriptor(typeof(DataProtectorTokenProvider<ApplicationUser>));
        options.Tokens.ProviderMap[PasswordResetTokenProvider.ProviderName] = new TokenProviderDescriptor(typeof(PasswordResetTokenProvider));
        var services = new ServiceCollection();
        services.AddLogging().AddDataProtection();
        services.AddTransient<DataProtectorTokenProvider<ApplicationUser>>();
        services.AddTransient<PasswordResetTokenProvider>();

        var store = new UserStore<ApplicationUser, Role, ApplicationDbContext, Guid, IdentityUserClaim<Guid>, UserRole,
            IdentityUserLogin<Guid>, IdentityUserToken<Guid>, IdentityRoleClaim<Guid>>(context);

        return new UserManager<ApplicationUser>(
            store,
            Options.Create(options),
            passwordHasher ?? new Argon2PasswordHasher<ApplicationUser>(FastHashing),
            [new UserValidator<ApplicationUser>()],
            [new PasswordValidator<ApplicationUser>(), .. extraPasswordValidators ?? []],
            new UpperInvariantLookupNormalizer(),
            new IdentityErrorDescriber(),
            services.BuildServiceProvider(),
            NullLogger<UserManager<ApplicationUser>>.Instance);
    }
}