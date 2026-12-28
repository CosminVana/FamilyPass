namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IAuthKeyAccessor
{
    byte[]? AuthKey { get; }
}