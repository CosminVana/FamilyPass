using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Account.Queries.GetSessions;

public class GetSessionsQuery : BaseQuery<IReadOnlyList<SessionDto>?>;

public class GetSessionsSummaryQuery : BaseQuery<SessionsSummaryDto?>;