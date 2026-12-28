using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IAuditService
{
    Task LogAsync(
        AuditAction action,
        AuditTargetType targetType,
        Guid? targetId,
        IAuditDetails? details = null,
        Guid? actorUserId = null,
        CancellationToken cancellationToken = default);
}