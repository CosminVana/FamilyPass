using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.ReportActivity;

public class ReportActivityCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<ReportActivityCommand, CommandResponse>
{
    public async Task<CommandResponse> Handle(ReportActivityCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var action = ReportActivityCommand.AllowedActions[request.Action];

        if (request.Action == ReportActivityCommand.Export)
        {
            var details = new ExportAuditDetails(request.Format!, request.Count!.Value, request.VaultCount!.Value);
            await auditService.LogAsync(action, AuditTargetType.User, userId, details, userId, cancellationToken);
            await applicationDbContext.SaveChangesAsync(cancellationToken);

            var email = await applicationDbContext.UserKeys
                .Where(k => k.UserId == userId)
                .Select(k => k.User.Email)
                .SingleOrDefaultAsync(cancellationToken);
            if (email is not null)
                emailService.Enqueue(EmailTemplates.ItemsExported(
                    email, details.ItemCount, details.Format == "encryptedJson", timeProvider.GetUtcNow().UtcDateTime));
            return CommandResponse.Ok();
        }

        await auditService.LogAsync(action, AuditTargetType.User, request.TargetUserId, actorUserId: userId, cancellationToken: cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}