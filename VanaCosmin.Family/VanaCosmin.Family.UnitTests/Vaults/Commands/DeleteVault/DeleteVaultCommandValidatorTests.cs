using VanaCosmin.Family.Application.Vaults.Commands.DeleteVault;

namespace VanaCosmin.Family.UnitTests.Vaults.Commands.DeleteVault;

[TestClass]
public sealed class DeleteVaultCommandValidatorTests
{
    private readonly DeleteVaultCommandValidator _validator = new();

    [TestMethod]
    public async Task A_vault_id_passes()
    {
        Assert.IsTrue((await _validator.ValidateAsync(new DeleteVaultCommand { Id = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task An_empty_vault_id_fails()
    {
        Assert.IsFalse((await _validator.ValidateAsync(new DeleteVaultCommand())).IsValid);
    }
}