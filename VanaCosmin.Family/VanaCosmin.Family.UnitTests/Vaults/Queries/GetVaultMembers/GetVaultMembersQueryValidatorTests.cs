using VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;

namespace VanaCosmin.Family.UnitTests.Vaults.Queries.GetVaultMembers;

[TestClass]
public sealed class GetVaultMembersQueryValidatorTests
{
    private readonly GetVaultMembersQueryValidator _validator = new();

    [TestMethod]
    public async Task A_vault_id_passes()
    {
        Assert.IsTrue((await _validator.ValidateAsync(new GetVaultMembersQuery { VaultId = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task An_empty_vault_id_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new GetVaultMembersQuery())).IsValid);
    }
}