using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.UpdatePreferences;

public class UpdatePreferencesCommandHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : ICommandHandler<UpdatePreferencesCommand, CommandResponse<UserPreferencesDto>>
{
    public async Task<CommandResponse<UserPreferencesDto>> Handle(UpdatePreferencesCommand request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(request.User?.Id, out var userId))
            throw new UnauthorizedAccessException("Sign in to continue.");

        var preferences = await applicationDbContext.UserPreferences.SingleOrDefaultAsync(p => p.UserId == userId, cancellationToken);
        if (preferences is null)
        {
            preferences = new UserPreferences { UserId = userId };
            applicationDbContext.UserPreferences.Add(preferences);
        }

        preferences.AutoLockMinutes = request.Preferences.AutoLockMinutes;
        preferences.ClipboardClearSeconds = request.Preferences.ClipboardClearSeconds;
        preferences.UpdatedAt = timeProvider.GetUtcNow().UtcDateTime;
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse<UserPreferencesDto>.Ok(new UserPreferencesDto
        {
            AutoLockMinutes = preferences.AutoLockMinutes,
            ClipboardClearSeconds = preferences.ClipboardClearSeconds,
        });
    }
}