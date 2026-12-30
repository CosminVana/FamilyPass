using System.Text.Json;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Shared.Services;

[MapServiceDependency(nameof(AuditService))]
public class AuditService(
    IApplicationDbContext applicationDbContext,
    IRequestInfoService requestInfoService,
    ICurrentUserService currentUserService,
    TimeProvider timeProvider) : IAuditService
{
    public const int MaxIpAddressLength = 45;
    public const int MaxUserAgentLength = 512;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task LogAsync(
        AuditAction action,
        AuditTargetType targetType,
        Guid? targetId,
        IAuditDetails? details = null,
        Guid? actorUserId = null,
        CancellationToken cancellationToken = default)
    {
        var actor = actorUserId ?? await GetCurrentUserIdAsync();
        var (vaultId, destinationVaultId) = VaultsOf(targetType, targetId, details);

        var entry = new AuditLog
        {
            Id = Guid.NewGuid(),
            ActorUserId = actor,
            Action = action,
            TargetType = targetType,
            TargetId = targetId,
            VaultId = vaultId,
            DestinationVaultId = destinationVaultId,
            Timestamp = timeProvider.GetUtcNow().UtcDateTime,
            IpAddress = Truncate(requestInfoService.IpAddress, MaxIpAddressLength),
            UserAgent = Truncate(requestInfoService.UserAgent, MaxUserAgentLength),
            Details = details is null ? null : JsonSerializer.Serialize(details, details.GetType(), JsonOptions),
        };

        await applicationDbContext.AuditLogs.AddAsync(entry, cancellationToken);
    }

    private static (Guid? VaultId, Guid? DestinationVaultId) VaultsOf(AuditTargetType targetType, Guid? targetId, IAuditDetails? details) =>
        details switch
        {
            ItemAuditDetails item => (item.VaultId, null),
            FolderAuditDetails folder => (folder.VaultId, null),
            ItemMoveAuditDetails move => (move.FromVaultId, move.ToVaultId),
            _ => (targetType == AuditTargetType.Vault ? targetId : null, null),
        };

    private async Task<Guid?> GetCurrentUserIdAsync()
    {
        var user = await currentUserService.GetAsync();
        return Guid.TryParse(user?.Id, out var id) ? id : null;
    }

    private static string? Truncate(string? value, int maxLength) =>
        value is null || value.Length <= maxLength ? value : value[..maxLength];
}