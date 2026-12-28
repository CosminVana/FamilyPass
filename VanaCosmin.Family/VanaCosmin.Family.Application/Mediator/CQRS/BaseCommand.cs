using Cortex.Mediator.Commands;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Application.Mediator.CQRS;

public class BaseCommand<T> : ICommand<T>, IRequiresAuthKey
{
    internal ICurrentUser? User { get; private set; }

    public void SetExecutingUser(ICurrentUser? user)
    {
        User = user;
    }
}