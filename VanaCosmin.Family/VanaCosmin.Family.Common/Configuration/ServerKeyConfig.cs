using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class ServerKeyConfig
{
    public const string SectionName = "ServerKeyConfig";
    public const int KeyLength = 32;

    public ServerKeyConfig()
    {
    }

    public ServerKeyConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public string Key { get; set; } = string.Empty;

    public string KeyVaultUri { get; set; } = string.Empty;

    public string KeyVaultSecretName { get; set; } = "FamilyPassServerKey";

    public bool UsesKeyVault => !string.IsNullOrWhiteSpace(KeyVaultUri);

    public void Validate()
    {
        if (!UsesKeyVault)
        {
            ParseKey(Key, $"{SectionName}:{nameof(Key)}");
            return;
        }

        if (!Uri.TryCreate(KeyVaultUri, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            throw new InvalidOperationException($"{SectionName}:{nameof(KeyVaultUri)} must be an https address, e.g. https://my-vault.vault.azure.net/.");

        if (string.IsNullOrWhiteSpace(KeyVaultSecretName))
            throw new InvalidOperationException($"{SectionName}:{nameof(KeyVaultSecretName)} is required when {nameof(KeyVaultUri)} is set.");
    }

    public static byte[] ParseKey(string? value, string source)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new InvalidOperationException(
                $"The server key is missing ({source}). It must be {KeyLength} random bytes in base64. See README.md.");

        var key = new byte[KeyLength];
        if (!Convert.TryFromBase64String(value.Trim(), key, out var written) || written != KeyLength)
            throw new InvalidOperationException($"The server key ({source}) must be exactly {KeyLength} bytes in base64.");

        return key;
    }
}