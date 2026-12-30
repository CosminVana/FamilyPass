using System.Security.Cryptography;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.AcceptVaultInvitation;
using VanaCosmin.Family.Application.Vaults.Commands.ConfirmVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;
using VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateOwnVaultKey;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Vaults.Commands;

[TestClass]
public sealed class VaultMemberCommandValidatorTests
{
    private static VaultInviteDto Invite() => new()
    {
        UserId = Guid.NewGuid(),
        Permission = VaultPermission.Edit,
        EncryptedRoster = CryptoBlobFactory.Create(256),
        RosterVersion = 2,
    };

    [TestMethod]
    public async Task A_valid_invite_passes()
    {
        var result = await new InviteVaultMemberCommandValidator().ValidateAsync(new InviteVaultMemberCommand { VaultId = Guid.NewGuid(), Invite = Invite() });
        Assert.IsTrue(result.IsValid);
    }

    [TestMethod]
    public async Task An_invite_needs_a_user_a_known_permission_a_roster_blob_and_a_version_above_one()
    {
        var validator = new InviteVaultMemberCommandValidator();
        InviteVaultMemberCommand[] invalid =
        [
            new() { VaultId = Guid.Empty, Invite = Invite() },
            new() { VaultId = Guid.NewGuid(), Invite = Invite() with { UserId = Guid.Empty } },
            new() { VaultId = Guid.NewGuid(), Invite = Invite() with { Permission = (VaultPermission)9 } },
            new() { VaultId = Guid.NewGuid(), Invite = Invite() with { EncryptedRoster = [1, 2, 3] } },
            new() { VaultId = Guid.NewGuid(), Invite = Invite() with { EncryptedRoster = CryptoBlobFactory.Create(70 * 1024) } },
            new() { VaultId = Guid.NewGuid(), Invite = Invite() with { RosterVersion = 1 } },
        ];

        foreach (var command in invalid)
            Assert.IsFalse((await validator.ValidateAsync(command)).IsValid);
    }

    [TestMethod]
    public async Task A_grant_needs_a_100_byte_sealed_key_and_a_64_byte_signature()
    {
        var validator = new ConfirmVaultMemberCommandValidator();
        ConfirmVaultMemberCommand Command(int sealedLength, int signatureLength, int version = 1) => new()
        {
            VaultId = Guid.NewGuid(),
            UserId = Guid.NewGuid(),
            Key = new VaultMemberKeyDto
            {
                EncryptedVaultKey = RandomNumberGenerator.GetBytes(sealedLength),
                GrantSignature = RandomNumberGenerator.GetBytes(signatureLength),
                KeyVersion = version,
            },
        };

        Assert.IsTrue((await validator.ValidateAsync(Command(100, 64))).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(Command(73, 64))).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(Command(100, 63))).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(Command(100, 64, version: 0))).IsValid);
    }

    [TestMethod]
    public async Task An_own_key_is_a_73_byte_wrapped_key()
    {
        var validator = new UpdateOwnVaultKeyCommandValidator();
        UpdateOwnVaultKeyCommand Command(byte[] key) => new() { VaultId = Guid.NewGuid(), Key = new OwnVaultKeyDto { EncryptedVaultKey = key, KeyVersion = 1 } };

        Assert.IsTrue((await validator.ValidateAsync(Command(CryptoBlobFactory.WrappedKey()))).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(Command(RandomNumberGenerator.GetBytes(100)))).IsValid);
    }

    [TestMethod]
    public async Task Removing_takes_an_optional_valid_roster()
    {
        var validator = new RemoveVaultMemberCommandValidator();
        var ids = new RemoveVaultMemberCommand { VaultId = Guid.NewGuid(), UserId = Guid.NewGuid() };

        Assert.IsTrue((await validator.ValidateAsync(ids)).IsValid);
        ids.Roster = new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(256), RosterVersion = 2 };
        Assert.IsTrue((await validator.ValidateAsync(ids)).IsValid);
        ids.Roster = new VaultRosterDto { EncryptedRoster = [0x02], RosterVersion = 2 };
        Assert.IsFalse((await validator.ValidateAsync(ids)).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new RemoveVaultMemberCommand { VaultId = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task Accepting_and_leaving_need_a_vault()
    {
        Assert.IsFalse((await new AcceptVaultInvitationCommandValidator().ValidateAsync(new AcceptVaultInvitationCommand())).IsValid);
        Assert.IsFalse((await new LeaveVaultCommandValidator().ValidateAsync(new LeaveVaultCommand())).IsValid);
        Assert.IsTrue((await new LeaveVaultCommandValidator().ValidateAsync(new LeaveVaultCommand { VaultId = Guid.NewGuid() })).IsValid);
    }

    [TestMethod]
    public async Task Handing_a_vault_over_needs_the_new_owner_the_details_and_both_versions()
    {
        var validator = new LeaveVaultCommandValidator();
        var handOver = new VaultHandOverDto
        {
            NewOwnerUserId = Guid.NewGuid(),
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            KeyVersion = 1,
            RowVersion = new byte[VaultErrors.RowVersionLength],
        };
        LeaveVaultCommand Command(VaultHandOverDto dto) => new() { VaultId = Guid.NewGuid(), HandOver = dto };

        Assert.IsTrue((await validator.ValidateAsync(Command(handOver))).IsValid);
        LeaveVaultCommand[] invalid =
        [
            Command(handOver with { NewOwnerUserId = Guid.Empty }),
            Command(handOver with { EncryptedMetadata = [0x02] }),
            Command(handOver with { EncryptedMetadata = CryptoBlobFactory.Create(VaultErrors.MaxEncryptedMetadataLength + 1) }),
            Command(handOver with { KeyVersion = 0 }),
            Command(handOver with { RowVersion = [1, 2, 3] }),
        ];
        foreach (var command in invalid)
            Assert.IsFalse((await validator.ValidateAsync(command)).IsValid);
    }

    [TestMethod]
    public async Task A_member_update_needs_ids_a_known_permission_and_the_next_roster()
    {
        var validator = new UpdateVaultMemberCommandValidator();
        static VaultMemberUpdateDto Update() => new()
        {
            Permission = VaultPermission.Edit,
            EncryptedRoster = CryptoBlobFactory.Create(512),
            RosterVersion = 2,
        };
        UpdateVaultMemberCommand Command(VaultMemberUpdateDto dto, Guid? userId = null) =>
            new() { VaultId = Guid.NewGuid(), UserId = userId ?? Guid.NewGuid(), Update = dto };

        Assert.IsTrue((await validator.ValidateAsync(Command(Update()))).IsValid);
        UpdateVaultMemberCommand[] invalid =
        [
            Command(Update(), Guid.Empty),
            Command(Update() with { Permission = (VaultPermission)9 }),
            Command(Update() with { EncryptedRoster = [1, 2, 3] }),
            Command(Update() with { RosterVersion = 1 }),
        ];
        foreach (var command in invalid)
            Assert.IsFalse((await validator.ValidateAsync(command)).IsValid);
    }
}