using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilies;

public class GetFamiliesQuery : BaseQuery<FamilyDto[]>;