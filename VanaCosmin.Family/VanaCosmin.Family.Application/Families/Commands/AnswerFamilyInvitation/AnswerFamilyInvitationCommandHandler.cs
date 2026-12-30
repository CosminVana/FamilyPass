using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.AnswerFamilyInvitation;

public class AnswerFamilyInvitationCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<AnswerFamilyInvitationCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(AnswerFamilyInvitationCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var invitation = await applicationDbContext.FamilyInvitations
            .Include(i => i.Family)
            .SingleOrDefaultAsync(i => i.Id == request.InvitationId, cancellationToken);
        if (invitation is null)
            return null;

        var caller = await FamilyInvitationViews.CallerAsync(applicationDbContext, userId, cancellationToken);
        if (caller?.NormalizedEmail is null || caller.NormalizedEmail != invitation.NormalizedEmail)
            return Failed(FamilyErrors.EmailMismatchKey, FamilyErrors.EmailMismatch);
        if (!caller.EmailConfirmed)
            return Failed(FamilyErrors.EmailNotConfirmedKey, FamilyErrors.EmailNotConfirmed);
        if (FamilyInvitationViews.StateAt(invitation, now) != FamilyInvitationState.Pending)
            return Failed(FamilyErrors.InvitationGoneKey, FamilyErrors.InvitationGone);

        if (request.Accept)
        {
            if (await applicationDbContext.FamilyMembers.AnyAsync(m => m.FamilyId == invitation.FamilyId && m.UserId == userId, cancellationToken))
                return Failed(FamilyErrors.AlreadyMemberKey, FamilyErrors.AlreadyMember);

            applicationDbContext.FamilyMembers.Add(new FamilyMember
            {
                FamilyId = invitation.FamilyId,
                UserId = userId,
                Role = invitation.Role,
                Status = FamilyMemberStatus.Accepted,
                InvitedByUserId = invitation.InvitedByUserId,
                InvitedAt = invitation.CreatedAt,
                JoinedAt = now,
            });
            invitation.AcceptedAt = now;
            invitation.AcceptedUserId = userId;
        }
        else
        {
            invitation.DeclinedAt = now;
        }

        await auditService.LogAsync(request.Accept ? AuditAction.FamilyInvitationAccepted : AuditAction.FamilyInvitationDeclined,
            AuditTargetType.Family, invitation.FamilyId,
            new FamilyInvitationAuditDetails(invitation.Id, invitation.Role.ToString()), userId, cancellationToken);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Failed(FamilyErrors.InvitationGoneKey, FamilyErrors.InvitationGone);
        }
        catch (DbUpdateException)
        {
            return Failed(FamilyErrors.AlreadyMemberKey, FamilyErrors.AlreadyMember);
        }

        var inviterEmail = await applicationDbContext.UserKeys
            .Where(k => k.UserId == invitation.InvitedByUserId)
            .Select(k => k.User.Email)
            .SingleOrDefaultAsync(cancellationToken);
        if (inviterEmail is not null)
            emailService.Enqueue(request.Accept
                ? EmailTemplates.FamilyInvitationAccepted(inviterEmail, caller.Name ?? "Someone", invitation.Family.Name)
                : EmailTemplates.FamilyInvitationDeclined(inviterEmail, caller.Name ?? "Someone", invitation.Family.Name));
        if (request.Accept && caller.Email is not null)
            emailService.Enqueue(EmailTemplates.AddedToFamily(caller.Email, invitation.Family.Name));

        return CommandResponse.Ok();
    }

    private static CommandResponse Failed(string key, string message) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}