using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.CreateFamilyInvitation;

public class CreateFamilyInvitationCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    ILookupNormalizer lookupNormalizer,
    IAuditService auditService,
    IEmailService emailService,
    FrontendConfig frontendConfig,
    TimeProvider timeProvider)
    : ICommandHandler<CreateFamilyInvitationCommand, CommandResponse<FamilyInvitationDto>?>
{
    public async Task<CommandResponse<FamilyInvitationDto>?> Handle(CreateFamilyInvitationCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var dto = request.Invitation;
        var email = dto.Email.Trim();
        var normalizedEmail = lookupNormalizer.NormalizeEmail(email);
        var now = timeProvider.GetUtcNow().UtcDateTime;

        var alreadyMember = await applicationDbContext.FamilyMembers
            .AnyAsync(m => m.FamilyId == request.FamilyId && m.User.NormalizedEmail == normalizedEmail, cancellationToken);
        if (alreadyMember)
            return Failed(nameof(CreateFamilyInvitationDto.Email), FamilyErrors.AlreadyMember);

        var plannedIds = dto.PlannedVaults.Select(v => v.VaultId).ToList();
        if (plannedIds.Count > 0)
        {
            var managed = await applicationDbContext.VaultMembers
                .CountAsync(m => plannedIds.Contains(m.VaultId)
                    && m.UserId == userId
                    && m.Permission == VaultPermission.Manage
                    && m.Status == VaultMemberStatus.Active
                    && (m.ExpiresAt == null || m.ExpiresAt > now)
                    && m.Vault.OwnerFamilyId == request.FamilyId, cancellationToken);
            if (managed != plannedIds.Count)
                return Failed(nameof(CreateFamilyInvitationDto.PlannedVaults), FamilyErrors.PlannedVaults);
        }

        var open = await applicationDbContext.FamilyInvitations
            .Where(i => i.FamilyId == request.FamilyId && i.NormalizedEmail == normalizedEmail
                && i.AcceptedAt == null && i.DeclinedAt == null && i.RevokedAt == null && i.ExpiresAt > now)
            .ToListAsync(cancellationToken);
        foreach (var old in open)
            old.RevokedAt = now;

        var (token, hash) = FamilyInvitationTokens.Create();
        var invitation = new FamilyInvitation
        {
            Id = Guid.NewGuid(),
            FamilyId = request.FamilyId,
            Email = email,
            NormalizedEmail = normalizedEmail,
            Role = dto.Role,
            TokenHash = hash,
            InvitedByUserId = userId,
            CreatedAt = now,
            ExpiresAt = now.AddDays(FamilyErrors.InvitationLifetimeDays),
            PlannedVaults = [.. dto.PlannedVaults.Select(v => new PlannedVault { VaultId = v.VaultId, Permission = v.Permission })],
        };
        applicationDbContext.FamilyInvitations.Add(invitation);

        var familyName = await applicationDbContext.Families
            .Where(f => f.Id == request.FamilyId)
            .Select(f => f.Name)
            .SingleAsync(cancellationToken);
        var inviter = await FamilyInvitationViews.CallerAsync(applicationDbContext, userId, cancellationToken);

        await auditService.LogAsync(AuditAction.FamilyInvitationSent, AuditTargetType.Family, request.FamilyId,
            new FamilyInvitationAuditDetails(invitation.Id, invitation.Role.ToString()), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        emailService.Enqueue(EmailTemplates.FamilyInvitation(email, familyName, inviter?.Name ?? "A family member",
            frontendConfig.Link(FamilyInvitationTokens.LinkPath, [new("token", token)])));

        return CommandResponse<FamilyInvitationDto>.Ok(new FamilyInvitationDto
        {
            Id = invitation.Id,
            FamilyId = invitation.FamilyId,
            Email = invitation.Email,
            Role = invitation.Role,
            InvitedByUserId = userId,
            CreatedAt = now,
            ExpiresAt = invitation.ExpiresAt,
            PlannedVaults = FamilyInvitationViews.Planned(invitation),
        });
    }

    private static CommandResponse<FamilyInvitationDto> Failed(string key, string message) =>
        CommandResponse<FamilyInvitationDto>.Failed([new ValidationFailure(key, message)]);
}