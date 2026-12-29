using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.UpgradeKdf;

public class UpgradeKdfCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    AccountKeyProtector accountKeyProtector,
    TimeProvider timeProvider)
    : ICommandHandler<UpgradeKdfCommand, CommandResponse<MasterPasswordVersionDto>?>
{
    public async Task<CommandResponse<MasterPasswordVersionDto>?> Handle(UpgradeKdfCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var keys = await MasterPasswordWraps.LoadAsync(applicationDbContext, userId, cancellationToken);
        if (keys is null)
            return null;
        if (keys.MasterPasswordVersion != request.Wrap.ExpectedMasterPasswordVersion)
            return MasterPasswordWraps.Conflict();

        var wrap = request.Wrap;
        var stronger = wrap.KdfMemoryKiB >= keys.KdfMemoryKiB
            && wrap.KdfIterations >= keys.KdfIterations
            && (wrap.KdfMemoryKiB > keys.KdfMemoryKiB || wrap.KdfIterations > keys.KdfIterations);
        if (!stronger)
            return CommandResponse<MasterPasswordVersionDto>.Failed([new ValidationFailure(nameof(MasterPasswordWrapDto.KdfMemoryKiB), AccountErrors.WeakerKdf)]);

        await MasterPasswordWraps.ApplyAsync(keys, wrap, accountKeyProtector, timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        await auditService.LogAsync(AuditAction.KdfUpgraded, AuditTargetType.User, userId, actorUserId: userId, cancellationToken: cancellationToken);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return MasterPasswordWraps.Conflict();
        }

        return CommandResponse<MasterPasswordVersionDto>.Ok(new MasterPasswordVersionDto { MasterPasswordVersion = keys.MasterPasswordVersion });
    }
}