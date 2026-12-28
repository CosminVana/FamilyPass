using VanaCosmin.Family.Application.Vaults.Queries.GetVault;

namespace VanaCosmin.Family.UnitTests.Vaults.Queries.GetVault;

[TestClass]
public sealed class GetVaultQueryValidatorTests
{
    private readonly GetVaultQueryValidator _validator = new();

    [TestMethod]
    public async Task A_vault_id_passes()
    {
        Assert.IsTrue((await _validator.ValidateAsync(new GetVaultQuery { Id = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task An_empty_vault_id_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new GetVaultQuery())).IsValid);
    }
}