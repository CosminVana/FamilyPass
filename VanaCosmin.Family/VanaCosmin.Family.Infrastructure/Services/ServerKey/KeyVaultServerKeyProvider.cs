using Azure.Security.KeyVault.Secrets;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.ServerKey;

public sealed class KeyVaultServerKeyProvider(SecretClient client, ServerKeyConfig config) : IServerKeyProvider, IDisposable
{
    private readonly SemaphoreSlim _loading = new(1, 1);
    private volatile byte[]? _key;

    public async Task<byte[]> GetKeyAsync(CancellationToken cancellationToken)
    {
        if (_key is { } loaded)
            return loaded;

        await _loading.WaitAsync(cancellationToken);
        try
        {
            if (_key is { } loadedMeanwhile)
                return loadedMeanwhile;

            var secret = await client.GetSecretAsync(config.KeyVaultSecretName, cancellationToken: cancellationToken);
            var key = ServerKeyConfig.ParseKey(secret.Value.Value, $"Key Vault secret {config.KeyVaultSecretName}");
            _key = key;
            return key;
        }
        finally
        {
            _loading.Release();
        }
    }

    public void Dispose() => _loading.Dispose();
}