using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.AcceptVaultInvitation;
using VanaCosmin.Family.Application.Vaults.Commands.ConfirmVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.CreateVault;
using VanaCosmin.Family.Application.Vaults.Commands.DeleteVault;
using VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;
using VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.RotateVault;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateOwnVaultKey;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMetadata;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultRoster;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVault;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaultRotation;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaults;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("vaults")]
public class VaultsController : BaseController
{
    [HttpGet]
    [ProducesResponseType(typeof(VaultDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetAll([FromQuery] Guid? familyId)
    {
        var result = await Mediator.QueryAsync(new GetVaultsQuery { FamilyId = familyId });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(VaultDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetById(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetVaultQuery { Id = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{id:guid}/members")]
    [ProducesResponseType(typeof(VaultMemberDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetMembers(Guid id, [FromQuery] VaultMemberStatus? status)
    {
        var result = await Mediator.QueryAsync(new GetVaultMembersQuery { VaultId = id, Status = status });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost("{id:guid}/members")]
    [ProducesResponseType(typeof(VaultMemberDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> InviteMember(Guid id, [FromBody] VaultInviteDto dto)
    {
        var response = await Mediator.SendAsync(new InviteVaultMemberCommand { VaultId = id, Invite = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return CreatedAtAction(nameof(GetMembers), new { id }, response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpPost("{id:guid}/members/me/accept")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> AcceptInvitation(Guid id) =>
        ToResult(await Mediator.SendAsync(new AcceptVaultInvitationCommand { VaultId = id }));

    [HttpDelete("{id:guid}/members/me")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Leave(Guid id, [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] VaultHandOverDto? handOver) =>
        ToResult(await Mediator.SendAsync(new LeaveVaultCommand { VaultId = id, HandOver = handOver }));

    [HttpPut("{id:guid}/members/me/key")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> UpdateOwnKey(Guid id, [FromBody] OwnVaultKeyDto dto) =>
        ToResult(await Mediator.SendAsync(new UpdateOwnVaultKeyCommand { VaultId = id, Key = dto }));

    [HttpGet("{id:guid}/rotation")]
    [ProducesResponseType(typeof(VaultRotationSnapshotDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetRotation(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetVaultRotationQuery { VaultId = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost("{id:guid}/rotate")]
    [RequestSizeLimit(VaultErrors.MaxRotationRequestBytes)]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Rotate(Guid id, [FromBody] VaultRotationDto dto) =>
        ToResult(await Mediator.SendAsync(new RotateVaultCommand { VaultId = id, Rotation = dto }));

    [HttpDelete("{id:guid}/members/{userId:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> RemoveMember(Guid id, Guid userId, [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] VaultRosterDto? roster) =>
        ToResult(await Mediator.SendAsync(new RemoveVaultMemberCommand { VaultId = id, UserId = userId, Roster = roster }));

    [HttpPut("{id:guid}/members/{userId:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> UpdateMember(Guid id, Guid userId, [FromBody] VaultMemberUpdateDto dto) =>
        ToResult(await Mediator.SendAsync(new UpdateVaultMemberCommand { VaultId = id, UserId = userId, Update = dto }));

    [HttpPut("{id:guid}/members/{userId:guid}/key")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> ConfirmMember(Guid id, Guid userId, [FromBody] VaultMemberKeyDto dto) =>
        ToResult(await Mediator.SendAsync(new ConfirmVaultMemberCommand { VaultId = id, UserId = userId, Key = dto }));

    [HttpPost]
    [ProducesResponseType(typeof(VaultDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Create([FromBody] CreateVaultDto dto)
    {
        var response = await Mediator.SendAsync(new CreateVaultCommand { Vault = dto });
        if (response is null)
            return NotFound();
        if (response.IsValid)
            return CreatedAtAction(nameof(GetById), new { id = response.Result!.Id }, response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpPut("{id:guid}/metadata")]
    [ProducesResponseType(typeof(VaultDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<VaultDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> UpdateMetadata(Guid id, [FromBody] VaultMetadataUpdateDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateVaultMetadataCommand { Id = id, Metadata = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpPut("{id:guid}/roster")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> UpdateRoster(Guid id, [FromBody] VaultRosterDto dto) =>
        ToResult(await Mediator.SendAsync(new UpdateVaultRosterCommand { VaultId = id, Roster = dto }));

    [HttpDelete("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var response = await Mediator.SendAsync(new DeleteVaultCommand { Id = id });
        if (response == null) return NotFound();
        if (response.IsValid) return NoContent();
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    private IActionResult ToResult(CommandResponse? response)
    {
        if (response == null) return NotFound();
        if (response.IsValid) return NoContent();
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    private static bool IsConflict(CommandResponse response) => response.Errors?.ContainsKey(VaultErrors.ConflictKey) == true;
}