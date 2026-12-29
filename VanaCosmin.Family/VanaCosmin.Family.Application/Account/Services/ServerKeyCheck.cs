using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using System.Data.Common;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Account.Services;

public class ServerKeyCheck(
    IServerKeyProvider serverKeyProvider,
    IApplicationDbContext applicationDbContext,
    AccountKeyProtector accountKeyProtector,
    ILogger<ServerKeyCheck> logger)
{
    public async Task RunAsync(CancellationToken cancellationToken)
    {
        await serverKeyProvider.GetKeyAsync(cancellationToken);

        try
        {
            var stored = await applicationDbContext.UserKeys.AsNoTracking()
                .OrderByDescending(k => k.UpdatedAt)
                .Select(k => new { k.UserId, k.EncryptedAccountKey })
                .FirstOrDefaultAsync(cancellationToken);
            if (stored is not null)
                await accountKeyProtector.UnprotectAsync(stored.UserId, stored.EncryptedAccountKey, cancellationToken);
        }
        catch (CryptographicException exception)
        {
            throw new InvalidOperationException(
                "The server key doesn't match this database: the stored account keys were encrypted with a different one. " +
                "Configure the key this database was created with. See README.md.", exception);
        }
        catch (DbException exception)
        {
            logger.LogWarning("The server key couldn't be compared with the database ({Reason}).", exception.GetType().Name);
        }
    }
}