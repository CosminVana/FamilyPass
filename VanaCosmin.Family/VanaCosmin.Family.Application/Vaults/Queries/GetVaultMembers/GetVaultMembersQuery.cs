using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;

public class GetVaultMembersQuery : BaseQuery<VaultMemberDto[]?>
{
    public Guid VaultId { get; set; }

    public VaultMemberStatus? Status { get; set; }
}

public class GetVaultMembersQueryValidator : AbstractValidator<GetVaultMembersQuery>
{
    public GetVaultMembersQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
        RuleFor(e => e.Status).IsInEnum();
    }
}