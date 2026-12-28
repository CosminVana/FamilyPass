using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Account.Queries.GetAccountKeys;

public class GetAccountKeysQueryHandler(IApplicationDbContext applicationDbContext)
    : IQueryHandler<GetAccountKeysQuery, AccountKeysDto?>
{
    public async Task<AccountKeysDto?> Handle(GetAccountKeysQuery request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(request.User?.Id, out var userId))
            return null;

        return await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => new AccountKeysDto
            {
                UserId = k.UserId,
                KdfAlgorithm = k.KdfAlgorithm,
                KdfSalt = k.KdfSalt,
                KdfMemoryKiB = k.KdfMemoryKiB,
                KdfIterations = k.KdfIterations,
                EncryptedAccountKey = k.EncryptedAccountKey,
                AccountKeyVersion = k.AccountKeyVersion,
                AccountKeyCreatedAt = k.AccountKeyCreatedAt,
                MasterPasswordVersion = k.MasterPasswordVersion,
                PublicEncryptionKey = k.PublicEncryptionKey,
                PublicSigningKey = k.PublicSigningKey,
                PublicKeySignature = k.PublicKeySignature,
                EncryptedPrivateEncryptionKey = k.EncryptedPrivateEncryptionKey,
                EncryptedPrivateSigningKey = k.EncryptedPrivateSigningKey,
                EncryptedContacts = k.EncryptedContacts,
                RowVersion = k.RowVersion,
            })
            .SingleOrDefaultAsync(cancellationToken);
    }
}