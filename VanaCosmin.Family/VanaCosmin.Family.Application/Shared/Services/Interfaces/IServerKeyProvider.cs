namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IServerKeyProvider
{
    Task<byte[]> GetKeyAsync(CancellationToken cancellationToken);
}