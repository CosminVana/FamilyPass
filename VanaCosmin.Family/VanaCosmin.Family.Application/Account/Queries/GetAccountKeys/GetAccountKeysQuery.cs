using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Queries.GetAccountKeys;

public class GetAccountKeysQuery : BaseQuery<AccountKeysDto?>;