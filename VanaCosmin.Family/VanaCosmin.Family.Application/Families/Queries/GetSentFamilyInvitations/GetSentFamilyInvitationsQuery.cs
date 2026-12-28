using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetSentFamilyInvitations;

public class GetSentFamilyInvitationsQuery : BaseQuery<SentFamilyInvitationDto[]>;