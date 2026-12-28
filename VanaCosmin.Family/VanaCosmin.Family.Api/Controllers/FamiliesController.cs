using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;
using VanaCosmin.Family.Application.Families;
using VanaCosmin.Family.Application.Families.Commands.AnswerFamilyInvitation;
using VanaCosmin.Family.Application.Families.Commands.CreateFamily;
using VanaCosmin.Family.Application.Families.Commands.CreateFamilyInvitation;
using VanaCosmin.Family.Application.Families.Commands.DeleteFamily;
using VanaCosmin.Family.Application.Families.Commands.LeaveFamily;
using VanaCosmin.Family.Application.Families.Commands.RemoveFamilyMember;
using VanaCosmin.Family.Application.Families.Commands.RevokeFamilyInvitation;
using VanaCosmin.Family.Application.Families.Commands.TransferFamilyOwnership;
using VanaCosmin.Family.Application.Families.Commands.UpdateFamily;
using VanaCosmin.Family.Application.Families.Commands.UpdateFamilyMember;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Queries.GetFamilies;
using VanaCosmin.Family.Application.Families.Queries.GetFamily;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitationByToken;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitations;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyMembers;
using VanaCosmin.Family.Application.Families.Queries.GetMyFamilyInvitations;
using VanaCosmin.Family.Application.Families.Queries.GetSentFamilyInvitations;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("families")]
public class FamiliesController : BaseController
{
    [HttpGet]
    [ProducesResponseType(typeof(FamilyDto[]), (int)HttpStatusCode.OK)]
    public async Task<IActionResult> GetAll() => Ok(await Mediator.QueryAsync(new GetFamiliesQuery()));

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(FamilyDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetById(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetFamilyQuery { Id = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost]
    [ProducesResponseType(typeof(FamilyDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> Create([FromBody] CreateFamilyDto dto)
    {
        var response = await Mediator.SendAsync(new CreateFamilyCommand { Family = dto });
        return response.IsValid
            ? CreatedAtAction(nameof(GetById), new { id = response.Result!.Id }, response.Result)
            : BadRequest(response);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType(typeof(FamilyDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<FamilyDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateFamilyDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateFamilyCommand { FamilyId = id, Family = dto });
        if (response == null)
            return NotFound();
        if (response.IsValid)
            return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<FamilyVaultsDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Delete(Guid id)
    {
        var response = await Mediator.SendAsync(new DeleteFamilyCommand { FamilyId = id });
        if (response == null)
            return NotFound();
        if (response.IsValid)
            return NoContent();
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpDelete("{id:guid}/members/me")]
    [ProducesResponseType(typeof(FamilyVaultsDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<FamilyVaultsDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Leave(Guid id)
    {
        var response = await Mediator.SendAsync(new LeaveFamilyCommand { FamilyId = id });
        if (response == null)
            return NotFound();
        if (response.IsValid)
            return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpGet("{id:guid}/activity")]
    [ProducesResponseType(typeof(ActivityPageDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetActivity(Guid id, [FromQuery] string? type, [FromQuery] DateTime? before, [FromQuery] int take = 50)
    {
        var result = await Mediator.QueryAsync(new GetFamilyActivityQuery { FamilyId = id, Type = type, Before = before, Take = take });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{id:guid}/members")]
    [ProducesResponseType(typeof(FamilyMemberDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetMembers(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetFamilyMembersQuery { FamilyId = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPut("{id:guid}/members/{userId:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> UpdateMember(Guid id, Guid userId, [FromBody] FamilyMemberUpdateDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateFamilyMemberCommand { FamilyId = id, UserId = userId, Member = dto });
        if (response is null)
            return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpDelete("{id:guid}/members/{userId:guid}")]
    [ProducesResponseType(typeof(FamilyMemberRemovalDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> RemoveMember(Guid id, Guid userId)
    {
        var response = await Mediator.SendAsync(new RemoveFamilyMemberCommand { FamilyId = id, UserId = userId });
        if (response is null)
            return NotFound();
        return response.IsValid ? Ok(response.Result) : BadRequest(response);
    }

    [HttpPost("{id:guid}/transfer-ownership")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> TransferOwnership(Guid id, [FromBody] TransferFamilyOwnershipDto dto)
    {
        var response = await Mediator.SendAsync(new TransferFamilyOwnershipCommand { FamilyId = id, Transfer = dto });
        if (response is null)
            return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPost("{id:guid}/invitations")]
    [EnableRateLimiting(RateLimitingInitialization.LookupPolicy)]
    [ProducesResponseType(typeof(FamilyInvitationDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Invite(Guid id, [FromBody] CreateFamilyInvitationDto dto)
    {
        var response = await Mediator.SendAsync(new CreateFamilyInvitationCommand { FamilyId = id, Invitation = dto });
        if (response is null)
            return NotFound();
        return response.IsValid ? StatusCode((int)HttpStatusCode.Created, response.Result) : BadRequest(response);
    }

    [HttpGet("{id:guid}/invitations")]
    [ProducesResponseType(typeof(FamilyInvitationDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetInvitations(Guid id)
    {
        var result = await Mediator.QueryAsync(new GetFamilyInvitationsQuery { FamilyId = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpDelete("{id:guid}/invitations/{invitationId:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> RevokeInvitation(Guid id, Guid invitationId)
    {
        var response = await Mediator.SendAsync(new RevokeFamilyInvitationCommand { FamilyId = id, InvitationId = invitationId });
        if (response is null)
            return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpGet("invitations")]
    [ProducesResponseType(typeof(ReceivedFamilyInvitationDto[]), (int)HttpStatusCode.OK)]
    public async Task<IActionResult> GetMyInvitations([FromQuery] string status = GetMyFamilyInvitationsQuery.PendingStatus) =>
        Ok(await Mediator.QueryAsync(new GetMyFamilyInvitationsQuery { Status = status }));

    [HttpGet("invitations/preview")]
    [ProducesResponseType(typeof(ReceivedFamilyInvitationDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> PreviewInvitation([FromQuery] string token)
    {
        var result = await Mediator.QueryAsync(new GetFamilyInvitationByTokenQuery { Token = token });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("invitations/sent")]
    [ProducesResponseType(typeof(SentFamilyInvitationDto[]), (int)HttpStatusCode.OK)]
    public async Task<IActionResult> GetSentInvitations() => Ok(await Mediator.QueryAsync(new GetSentFamilyInvitationsQuery()));

    [HttpPost("invitations/{invitationId:guid}/accept")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public Task<IActionResult> AcceptInvitation(Guid invitationId) => Answer(invitationId, accept: true);

    [HttpPost("invitations/{invitationId:guid}/decline")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public Task<IActionResult> DeclineInvitation(Guid invitationId) => Answer(invitationId, accept: false);

    private async Task<IActionResult> Answer(Guid invitationId, bool accept)
    {
        var response = await Mediator.SendAsync(new AnswerFamilyInvitationCommand { InvitationId = invitationId, Accept = accept });
        if (response is null)
            return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    private static bool IsConflict(CommandResponse response) => response.Errors?.ContainsKey(FamilyErrors.ConflictKey) == true;
}