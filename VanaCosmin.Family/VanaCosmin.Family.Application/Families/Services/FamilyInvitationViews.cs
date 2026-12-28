using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

public sealed record CallerAccount(string? Email, string? NormalizedEmail, bool EmailConfirmed, string? Name);

public static class FamilyInvitationViews
{
    public static FamilyInvitationState StateAt(FamilyInvitation invitation, DateTime now) =>
        invitation.AcceptedAt is not null ? FamilyInvitationState.Accepted
        : invitation.DeclinedAt is not null ? FamilyInvitationState.Declined
        : invitation.RevokedAt is not null ? FamilyInvitationState.Revoked
        : invitation.ExpiresAt <= now ? FamilyInvitationState.Expired
        : FamilyInvitationState.Pending;

    public static PlannedVaultDto[] Planned(FamilyInvitation invitation) =>
        [.. invitation.PlannedVaults.Select(v => new PlannedVaultDto { VaultId = v.VaultId, Permission = v.Permission })];

    public static Task<CallerAccount?> CallerAsync(IApplicationDbContext db, Guid userId, CancellationToken cancellationToken) =>
        db.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => new CallerAccount(k.User.Email, k.User.NormalizedEmail, k.User.EmailConfirmed, k.User.DisplayName ?? k.User.Email))
            .SingleOrDefaultAsync(cancellationToken);

    public static async Task<ReceivedFamilyInvitationDto[]> ReceivedAsync(
        IApplicationDbContext db, IQueryable<FamilyInvitation> invitations, CallerAccount? caller, DateTime now, CancellationToken cancellationToken)
    {
        var rows = await invitations
            .AsNoTracking()
            .Select(i => new
            {
                Invitation = i,
                FamilyName = i.Family.Name,
                MemberCount = i.Family.Members.Count(m => m.Status == FamilyMemberStatus.Accepted),
            })
            .ToListAsync(cancellationToken);
        var inviterIds = rows.Select(r => r.Invitation.InvitedByUserId).Distinct().ToList();
        var names = await db.UserKeys
            .AsNoTracking()
            .Where(k => inviterIds.Contains(k.UserId))
            .Select(k => new { k.UserId, Name = k.User.DisplayName ?? k.User.Email })
            .ToDictionaryAsync(k => k.UserId, k => k.Name, cancellationToken);

        return [.. rows.Select(r => new ReceivedFamilyInvitationDto
        {
            Id = r.Invitation.Id,
            FamilyId = r.Invitation.FamilyId,
            FamilyName = r.FamilyName,
            FamilyMemberCount = r.MemberCount,
            InvitedByName = names.GetValueOrDefault(r.Invitation.InvitedByUserId),
            Role = r.Invitation.Role,
            PlannedVaultCount = r.Invitation.PlannedVaults.Count,
            ExpiresAt = r.Invitation.ExpiresAt,
            State = StateAt(r.Invitation, now),
            EmailMatches = caller?.NormalizedEmail is not null && caller.NormalizedEmail == r.Invitation.NormalizedEmail,
            EmailConfirmed = caller?.EmailConfirmed == true,
        })];
    }
}