using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class QueryCurrentUserBehavior<TRequest, TResponse>(ICurrentUserService currentUserService) : IQueryPipelineBehavior<TRequest, TResponse> where TRequest : IQuery<TResponse>
{
    public async Task<TResponse> Handle(TRequest query, QueryHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (query is BaseQuery<TResponse> baseQuery)
            baseQuery.SetExecutingUser(await currentUserService.GetAsync());

        return await next();
    }
}