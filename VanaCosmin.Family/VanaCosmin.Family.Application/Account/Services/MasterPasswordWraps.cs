using FluentValidation;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Services;

public static class MasterPasswordWraps
{
    public sealed class Validator : AbstractValidator<MasterPasswordWrapDto>
    {
        public Validator()
        {
            RuleFor(e => e.NewSalt).Must(salt => salt is { Length: KdfPolicy.SaltLength }).WithMessage("Must be 16 bytes.");
            RuleFor(e => e.KdfMemoryKiB).Must(KdfPolicy.IsValidMemoryKiB).WithMessage(AccountErrors.InvalidKdfMemory);
            RuleFor(e => e.KdfIterations).Must(KdfPolicy.IsValidIterations).WithMessage(AccountErrors.InvalidKdfIterations);
            RuleFor(e => e.EncryptedAccountKey)
                .Must(blob => blob is not null && CryptoBlob.IsValidWrappedKey(blob))
                .WithMessage(AccountErrors.WrappedKey);
            RuleFor(e => e.ExpectedMasterPasswordVersion).GreaterThanOrEqualTo(1);
        }
    }

    public static void Apply(UserKeys keys, MasterPasswordWrapDto wrap, DateTime now)
    {
        keys.KdfSalt = wrap.NewSalt;
        keys.KdfMemoryKiB = wrap.KdfMemoryKiB;
        keys.KdfIterations = wrap.KdfIterations;
        keys.EncryptedAccountKey = wrap.EncryptedAccountKey;
        keys.MasterPasswordVersion++;
        keys.UpdatedAt = now;
    }

    public static Task<UserKeys?> LoadAsync(IApplicationDbContext applicationDbContext, Guid userId, CancellationToken cancellationToken) =>
        applicationDbContext.UserKeys.Include(k => k.User).SingleOrDefaultAsync(k => k.UserId == userId, cancellationToken);

    public static CommandResponse<MasterPasswordVersionDto> Conflict() =>
        CommandResponse<MasterPasswordVersionDto>.Failed([new ValidationFailure(AccountErrors.ConflictKey, AccountErrors.MasterPasswordConflict)]);
}