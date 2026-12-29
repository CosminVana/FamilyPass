using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.ServerKey;

public class ConfigurationServerKeyProvider(ServerKeyConfig config) : IServerKeyProvider
{
    private readonly byte[] _key = ServerKeyConfig.ParseKey(config.Key, $"{ServerKeyConfig.SectionName}:{nameof(ServerKeyConfig.Key)}");

    public Task<byte[]> GetKeyAsync(CancellationToken cancellationToken) => Task.FromResult(_key);
}