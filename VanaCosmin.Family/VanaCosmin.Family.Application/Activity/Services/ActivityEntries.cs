using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Activity.Services;

public static class ActivityEntries
{
    public const int DefaultTake = 50;
    public const int MaxTake = 100;

    public static IEnumerable<Guid> VaultsOf(AuditLog row, JsonElement? details)
    {
        if (row.TargetType == AuditTargetType.Vault && row.TargetId is { } vaultId)
            yield return vaultId;
        if (details is not { ValueKind: JsonValueKind.Object } json)
            yield break;
        foreach (var name in new[] { "vaultId", "fromVaultId", "toVaultId" })
        {
            if (json.TryGetProperty(name, out var value) && value.TryGetGuid(out var id))
                yield return id;
        }
    }

    public static JsonElement? Parse(string? details)
    {
        if (string.IsNullOrEmpty(details))
            return null;
        try
        {
            using var document = JsonDocument.Parse(details);
            return document.RootElement.Clone();
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static Guid? SubjectOf(JsonElement? details) =>
        details is { ValueKind: JsonValueKind.Object } json && json.TryGetProperty("memberUserId", out var value) && value.TryGetGuid(out var id)
            ? id
            : null;

    public static async Task<Dictionary<Guid, string>> NamesAsync(
        IApplicationDbContext applicationDbContext, IEnumerable<Guid> userIds, CancellationToken cancellationToken)
    {
        var ids = userIds.Distinct().ToList();
        if (ids.Count == 0)
            return [];
        var names = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => ids.Contains(k.UserId))
            .Select(k => new { k.UserId, Name = k.User.DisplayName ?? k.User.Email })
            .ToListAsync(cancellationToken);
        return names.Where(n => n.Name != null).ToDictionary(n => n.UserId, n => n.Name!);
    }

    public static ActivityEntryDto Entry(
        AuditLog row, JsonElement? details, Guid? vaultId, IReadOnlyDictionary<Guid, string> names, bool includeRequestInfo)
    {
        var subject = SubjectOf(details);
        return new ActivityEntryDto
        {
            Id = row.Id,
            Action = row.Action.ToString(),
            Category = ActivityCategories.Of(row.Action).ToString(),
            Timestamp = row.Timestamp,
            ActorUserId = row.ActorUserId,
            ActorName = row.ActorUserId is { } actor ? names.GetValueOrDefault(actor) : null,
            TargetType = row.TargetType.ToString(),
            TargetId = row.TargetId,
            VaultId = vaultId,
            SubjectUserId = subject,
            SubjectName = subject is { } id ? names.GetValueOrDefault(id) : null,
            Details = details,
            IpAddress = includeRequestInfo ? row.IpAddress : null,
            UserAgent = includeRequestInfo ? row.UserAgent : null,
        };
    }

    public static ActivityEntryDto HiddenEntry(AuditLog row, IReadOnlyDictionary<Guid, string> names) => new()
    {
        Id = row.Id,
        Action = row.Action.ToString(),
        Category = ActivityCategories.Of(row.Action).ToString(),
        Timestamp = row.Timestamp,
        ActorUserId = row.ActorUserId,
        ActorName = row.ActorUserId is { } actor ? names.GetValueOrDefault(actor) : null,
        TargetType = row.TargetType.ToString(),
        Hidden = true,
    };
}