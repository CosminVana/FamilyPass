using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Services;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Commands.DeleteUser;

public class DeleteUserCommandHandler(
    IApplicationDbContext applicationDbContext,
    UserManager<ApplicationUser> userManager,
    IAuditService auditService,
    IEmailService emailService,
    AccountEraser accountEraser,
    TimeProvider timeProvider)
    : ICommandHandler<DeleteUserCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(DeleteUserCommand request, CancellationToken cancellationToken)
    {
        var administratorId = await GlobalAdministrators.RequireAsync(userManager, request.User);
        if (request.UserId == administratorId)
            return CommandResponse.Failed([new ValidationFailure(nameof(request.UserId), UserErrors.DeleteSelf)]);

        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var email = user.Email;
        AccountErasure erasure;
        await using (var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken))
        {
            var plan = await UserDeletionPlan.LoadAsync(applicationDbContext, user.Id, now, cancellationToken);
            if (plan.VaultsInUse.Count > 0 || NewOwners(plan, request.Deletion) is not { } newOwners)
                return Changed();

            try
            {
                await LeaveVaultsAsync(plan, administratorId, now, cancellationToken);
                await DeleteVaultsAsync(plan, administratorId, cancellationToken);
                foreach (var (owner, next) in newOwners)
                    await FamilyOwnershipTransfer.ApplyAsync(applicationDbContext, auditService, emailService, owner, next,
                        AuditAction.FamilyOwnershipTransferred, administratorId, cancellationToken);
                foreach (var family in plan.DeletedFamilies)
                    await FamilyRemoval.ApplyAsync(applicationDbContext, auditService, family, AuditAction.FamilyDeleted, administratorId, cancellationToken);
                await applicationDbContext.SaveChangesAsync(cancellationToken);

                erasure = await accountEraser.DetachAsync(user, AuditAction.FamilyMemberRemoved, administratorId, now, cancellationToken);
                await accountEraser.EraseAsync(user, cancellationToken);
                await auditService.LogAsync(AuditAction.AccountDeletedByAdministrator, AuditTargetType.User, user.Id, erasure.Details,
                    administratorId, cancellationToken);
                await applicationDbContext.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(cancellationToken);
                emailService.DiscardQueued();
                return Changed();
            }
        }

        accountEraser.ForgetSessions(erasure);
        if (email is not null)
            emailService.Enqueue(EmailTemplates.AccountDeletedByAdministrator(email, now));

        return CommandResponse.Ok();
    }

    private async Task LeaveVaultsAsync(UserDeletionPlan plan, Guid administratorId, DateTime now, CancellationToken cancellationToken)
    {
        foreach (var member in plan.LeftVaults)
        {
            if (member.Status == VaultMemberStatus.Invited)
            {
                applicationDbContext.VaultMembers.Remove(member);
                await auditService.LogAsync(AuditAction.VaultInvitationCancelled, AuditTargetType.Vault, member.VaultId,
                    new VaultMemberAuditDetails(member.UserId, member.Permission.ToString()), administratorId, cancellationToken);
            }
            else
            {
                await VaultMemberRemoval.ApplyAsync(applicationDbContext, auditService, emailService, member.Vault, member,
                    AuditAction.VaultMemberRemoved, administratorId, now, cancellationToken);
            }
        }
    }

    private async Task DeleteVaultsAsync(UserDeletionPlan plan, Guid administratorId, CancellationToken cancellationToken)
    {
        foreach (var vault in plan.DeletedVaults)
        {
            applicationDbContext.Vaults.Remove(vault);
            await auditService.LogAsync(AuditAction.VaultDeleted, AuditTargetType.Vault, vault.Id,
                new VaultAuditDetails(vault.Type.ToString()), administratorId, cancellationToken);
        }
    }

    private static List<(FamilyMember Owner, FamilyMember Next)>? NewOwners(UserDeletionPlan plan, UserDeletionDto deletion)
    {
        var chosen = deletion.NewFamilyOwners.ToDictionary(o => o.FamilyId, o => o.NewOwnerId);
        if (!chosen.Keys.ToHashSet().SetEquals(plan.HandOvers.Select(h => h.Owner.FamilyId)))
            return null;

        List<(FamilyMember, FamilyMember)> owners = [];
        foreach (var handOver in plan.HandOvers)
        {
            var next = handOver.Candidates.SingleOrDefault(c => c.UserId == chosen[handOver.Owner.FamilyId]);
            if (next is null)
                return null;
            owners.Add((handOver.Owner, next));
        }
        return owners;
    }

    private static CommandResponse Changed() =>
        CommandResponse.Failed([new ValidationFailure(UserErrors.ConflictKey, UserErrors.DeletionChanged)]);
}