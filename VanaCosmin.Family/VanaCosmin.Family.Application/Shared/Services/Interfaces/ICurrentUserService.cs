using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface ICurrentUserService
{
    public Task<ICurrentUser?> GetAsync();
}