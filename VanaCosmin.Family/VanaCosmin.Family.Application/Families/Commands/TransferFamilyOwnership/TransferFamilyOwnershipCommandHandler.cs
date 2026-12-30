using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.TransferFamilyOwnership;

public class TransferFamilyOwnershipCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService,
    IEmailService emailService)
    : ICommandHandler<TransferFamilyOwnershipCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(TransferFamilyOwnershipCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireOwnerAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var newOwnerId = request.Transfer.NewOwnerId;
        var rows = await applicationDbContext.FamilyMembers
            .Include(m => m.Family)
            .Include(m => m.User)
            .Where(m => m.FamilyId == request.FamilyId && (m.UserId == userId || m.UserId == newOwnerId))
            .ToListAsync(cancellationToken);
        var owner = rows.Single(m => m.UserId == userId);
        var next = rows.SingleOrDefault(m => m.UserId == newOwnerId && m.Status == FamilyMemberStatus.Accepted);
        if (next is null || newOwnerId == userId)
            return CommandResponse.Failed([new ValidationFailure(nameof(TransferFamilyOwnershipDto.NewOwnerId), FamilyErrors.NewOwner)]);

        await using var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken);
        await FamilyOwnershipTransfer.ApplyAsync(applicationDbContext, auditService, emailService, owner, next,
            AuditAction.FamilyOwnershipTransferred, userId, cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        if (owner.User.Email is { } oldEmail)
            emailService.Enqueue(EmailTemplates.FamilyOwnershipGiven(oldEmail, owner.Family.Name, next.User.DisplayName ?? next.User.Email ?? "Another member"));
        return CommandResponse.Ok();
    }
}