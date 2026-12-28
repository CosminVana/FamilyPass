using Cortex.Mediator.Queries;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Application.Mediator.CQRS;

public class BaseQuery<T> : IQuery<T>
{
    internal ICurrentUser? User { get; private set; }

    public void SetExecutingUser(ICurrentUser? user)
    {
        User = user;
    }
}