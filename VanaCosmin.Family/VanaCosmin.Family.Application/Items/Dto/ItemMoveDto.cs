namespace VanaCosmin.Family.Application.Items.Dto;

public sealed record ItemMoveDto
{
    public Guid TargetVaultId { get; init; }

    public Guid? FolderId { get; init; }

    public int Revision { get; init; }

    public byte[] EncryptedItemKey { get; init; } = [];
    public int ItemKeyVaultKeyVersion { get; init; }

    public byte[] EncryptedPayload { get; init; } = [];
}