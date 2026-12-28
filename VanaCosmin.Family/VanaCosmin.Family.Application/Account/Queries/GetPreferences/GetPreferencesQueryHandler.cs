using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Queries.GetPreferences;

public class GetPreferencesQueryHandler(IApplicationDbContext applicationDbContext)
    : IQueryHandler<GetPreferencesQuery, UserPreferencesDto?>
{
    public async Task<UserPreferencesDto?> Handle(GetPreferencesQuery request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(request.User?.Id, out var userId))
            return null;

        var stored = await applicationDbContext.UserPreferences
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .Select(p => new UserPreferencesDto { AutoLockMinutes = p.AutoLockMinutes, ClipboardClearSeconds = p.ClipboardClearSeconds })
            .SingleOrDefaultAsync(cancellationToken);

        return stored ?? new UserPreferencesDto
        {
            AutoLockMinutes = UserPreferences.DefaultAutoLockMinutes,
            ClipboardClearSeconds = UserPreferences.DefaultClipboardClearSeconds,
        };
    }
}