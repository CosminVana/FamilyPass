using System.Linq.Expressions;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Folders.Dto;

public sealed record FolderDto
{
    public Guid Id { get; init; }
    public Guid VaultId { get; init; }
    public Guid? ParentFolderId { get; init; }

    public byte[] EncryptedName { get; init; } = [];

    public int KeyVersion { get; init; }
    public byte[] RowVersion { get; init; } = [];

    public static readonly Expression<Func<Folder, FolderDto>> Projection = f => new FolderDto
    {
        Id = f.Id,
        VaultId = f.VaultId,
        ParentFolderId = f.ParentFolderId,
        EncryptedName = f.EncryptedName,
        KeyVersion = f.KeyVersion,
        RowVersion = f.RowVersion,
    };

    private static readonly Func<Folder, FolderDto> Compiled = Projection.Compile();

    public static FolderDto From(Folder folder) => Compiled(folder);
}

public sealed record FolderWriteDto
{
    public Guid Id { get; init; }

    public Guid? ParentFolderId { get; init; }

    public byte[] EncryptedName { get; init; } = [];

    public int KeyVersion { get; init; }
}

public sealed record FolderUpdateDto
{
    public Guid? ParentFolderId { get; init; }
    public byte[] EncryptedName { get; init; } = [];
    public int KeyVersion { get; init; }

    public byte[] RowVersion { get; init; } = [];
}