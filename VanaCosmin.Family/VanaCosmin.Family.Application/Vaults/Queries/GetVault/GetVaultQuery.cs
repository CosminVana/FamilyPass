using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVault;

public class GetVaultQuery : BaseQuery<VaultDto?>
{
    public Guid Id { get; set; }
}

public class GetVaultQueryValidator : AbstractValidator<GetVaultQuery>
{
    public GetVaultQueryValidator()
    {
        RuleFor(e => e.Id).NotEmpty();
    }
}