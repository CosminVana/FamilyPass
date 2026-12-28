using Microsoft.AspNetCore.WebUtilities;
using System.Security.Cryptography;

namespace VanaCosmin.Family.Application.Families.Services;

public static class FamilyInvitationTokens
{
    public const int TokenBytes = 32;
    public const string LinkPath = "/families/invitations/";

    public static (string Token, byte[] Hash) Create()
    {
        var raw = RandomNumberGenerator.GetBytes(TokenBytes);
        return (WebEncoders.Base64UrlEncode(raw), SHA256.HashData(raw));
    }

    public static byte[]? Hash(string? token)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 64)
            return null;
        try
        {
            var raw = WebEncoders.Base64UrlDecode(token);
            return raw.Length == TokenBytes ? SHA256.HashData(raw) : null;
        }
        catch (FormatException)
        {
            return null;
        }
    }
}