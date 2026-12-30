using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class TestServerKey
{
    public static IServerKeyProvider Provider { get; } = new ConfigurationServerKeyProvider(TestConfigs.ServerKey());

    public static AccountKeyProtector Protector { get; } = new(Provider);

    public static byte[] Protect(Guid userId, byte[] encryptedAccountKey) =>
        Protector.ProtectAsync(userId, encryptedAccountKey, CancellationToken.None).GetAwaiter().GetResult();

    public static byte[] Unprotect(Guid userId, byte[] stored) =>
        Protector.UnprotectAsync(userId, stored, CancellationToken.None).GetAwaiter().GetResult();
}