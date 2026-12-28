namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record ContactsWriteDto
{
    public byte[] EncryptedContacts { get; init; } = [];

    public byte[] ExpectedRowVersion { get; init; } = [];
}

public sealed record ContactsDto
{
    public byte[]? EncryptedContacts { get; init; }
    public byte[] RowVersion { get; init; } = [];
}