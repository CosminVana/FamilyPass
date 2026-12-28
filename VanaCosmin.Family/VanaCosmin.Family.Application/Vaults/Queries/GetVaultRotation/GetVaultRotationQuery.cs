using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaultRotation;

public class GetVaultRotationQuery : BaseQuery<VaultRotationSnapshotDto?>
{
    public Guid VaultId { get; set; }
}

public class GetVaultRotationQueryValidator : AbstractValidator<GetVaultRotationQuery>
{
    public GetVaultRotationQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
    }
}