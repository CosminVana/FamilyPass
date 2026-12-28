using System.Linq.Expressions;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Dto;

public sealed record ItemDto
{
    public Guid Id { get; init; }
    public Guid VaultId { get; init; }
    public Guid? FolderId { get; init; }

    public byte[] EncryptedItemKey { get; init; } = [];

    public int ItemKeyVaultKeyVersion { get; init; }

    public byte[] EncryptedPayload { get; init; } = [];

    public int Revision { get; init; }
    public DateTime UpdatedAt { get; init; }
    public Guid UpdatedByUserId { get; init; }

    public DateTime? DeletedAt { get; init; }

    public Guid? DeletedByUserId { get; init; }

    public DateTime? PurgeAt { get; init; }

    public byte[] RowVersion { get; init; } = [];

    public bool IsFavorite { get; init; }

    public static readonly Expression<Func<Item, ItemDto>> Projection = i => new ItemDto
    {
        Id = i.Id,
        VaultId = i.VaultId,
        FolderId = i.FolderId,
        EncryptedItemKey = i.EncryptedItemKey,
        ItemKeyVaultKeyVersion = i.ItemKeyVaultKeyVersion,
        EncryptedPayload = i.EncryptedPayload,
        Revision = i.Revision,
        UpdatedAt = i.UpdatedAt,
        UpdatedByUserId = i.UpdatedByUserId,
        DeletedAt = i.DeletedAt,
        DeletedByUserId = i.DeletedAt == null ? null : i.DeletedByUserId,
        RowVersion = i.RowVersion,
    };

    private static readonly Func<Item, ItemDto> Compiled = Projection.Compile();

    public static ItemDto From(Item item) => Compiled(item);

    public ItemDto WithPurgeAt(int retentionDays) =>
        DeletedAt is { } deletedAt ? this with { PurgeAt = deletedAt.AddDays(retentionDays) } : this;
}

public sealed record ItemRevisionDto
{
    public int Revision { get; init; }
    public byte[] EncryptedPayload { get; init; } = [];
    public Guid CreatedByUserId { get; init; }
    public DateTime CreatedAt { get; init; }

    public static readonly Expression<Func<ItemRevision, ItemRevisionDto>> Projection = r => new ItemRevisionDto
    {
        Revision = r.Revision,
        EncryptedPayload = r.EncryptedPayload,
        CreatedByUserId = r.CreatedByUserId,
        CreatedAt = r.CreatedAt,
    };
}

public sealed record ItemWriteDto
{
    public Guid Id { get; init; }

    public Guid? FolderId { get; init; }

    public byte[] EncryptedItemKey { get; init; } = [];
    public int ItemKeyVaultKeyVersion { get; init; }
    public byte[] EncryptedPayload { get; init; } = [];
}

public sealed record ItemFavoriteDto
{
    public bool IsFavorite { get; init; }
}

public sealed record ItemUpdateDto
{
    public Guid? FolderId { get; init; }

    public byte[] EncryptedPayload { get; init; } = [];

    public int Revision { get; init; }

    public byte[] RowVersion { get; init; } = [];
}