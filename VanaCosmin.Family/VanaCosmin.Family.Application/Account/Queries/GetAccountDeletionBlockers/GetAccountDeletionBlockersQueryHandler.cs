using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Account.Queries.GetAccountDeletionBlockers;

public class GetAccountDeletionBlockersQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetAccountDeletionBlockersQuery, AccountDeletionBlockersDto>
{
    public Task<AccountDeletionBlockersDto> Handle(GetAccountDeletionBlockersQuery request, CancellationToken cancellationToken) =>
        AccountDeletionBlockers.LoadAsync(applicationDbContext, request.User.RequireUserId(), timeProvider.GetUtcNow().UtcDateTime,
            cancellationToken);
}