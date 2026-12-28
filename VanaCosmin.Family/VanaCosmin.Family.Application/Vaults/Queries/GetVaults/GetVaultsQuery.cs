using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaults;

public class GetVaultsQuery : BaseQuery<VaultDto[]?>
{
    public Guid? FamilyId { get; set; }
}