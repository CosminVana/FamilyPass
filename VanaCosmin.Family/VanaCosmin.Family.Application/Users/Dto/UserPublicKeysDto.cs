using System.Linq.Expressions;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Dto;

public sealed record UserPublicKeysDto
{
    public Guid UserId { get; init; }

    public string? Email { get; init; }

    public string? DisplayName { get; init; }

    public byte[] PublicEncryptionKey { get; init; } = [];

    public byte[] PublicSigningKey { get; init; } = [];

    public byte[] PublicKeySignature { get; init; } = [];

    public int AccountKeyVersion { get; init; }

    public static readonly Expression<Func<UserKeys, UserPublicKeysDto>> Projection = k => new UserPublicKeysDto
    {
        UserId = k.UserId,
        Email = k.User.Email,
        DisplayName = k.User.DisplayName,
        PublicEncryptionKey = k.PublicEncryptionKey,
        PublicSigningKey = k.PublicSigningKey,
        PublicKeySignature = k.PublicKeySignature,
        AccountKeyVersion = k.AccountKeyVersion,
    };
}