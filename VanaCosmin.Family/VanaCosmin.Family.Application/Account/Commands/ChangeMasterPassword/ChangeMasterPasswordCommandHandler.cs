using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.ChangeMasterPassword;

public class ChangeMasterPasswordCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    AccountKeyProtector accountKeyProtector,
    TimeProvider timeProvider)
    : ICommandHandler<ChangeMasterPasswordCommand, CommandResponse<MasterPasswordVersionDto>?>
{
    public async Task<CommandResponse<MasterPasswordVersionDto>?> Handle(ChangeMasterPasswordCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var keys = await MasterPasswordWraps.LoadAsync(applicationDbContext, userId, cancellationToken);
        if (keys is null)
            return null;
        if (keys.MasterPasswordVersion != request.Wrap.ExpectedMasterPasswordVersion)
            return MasterPasswordWraps.Conflict();

        var now = timeProvider.GetUtcNow().UtcDateTime;
        await MasterPasswordWraps.ApplyAsync(keys, request.Wrap, accountKeyProtector, now, cancellationToken);
        await auditService.LogAsync(AuditAction.MasterPasswordChanged, AuditTargetType.User, userId, actorUserId: userId, cancellationToken: cancellationToken);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return MasterPasswordWraps.Conflict();
        }

        if (keys.User.Email is { } email)
            emailService.Enqueue(EmailTemplates.MasterPasswordChanged(email, now));
        return CommandResponse<MasterPasswordVersionDto>.Ok(new MasterPasswordVersionDto { MasterPasswordVersion = keys.MasterPasswordVersion });
    }
}