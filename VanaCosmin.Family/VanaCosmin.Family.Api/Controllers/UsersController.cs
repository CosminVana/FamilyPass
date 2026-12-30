using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users;
using VanaCosmin.Family.Application.Users.Commands.DeleteUser;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Queries.GetUserDeletionPreview;
using VanaCosmin.Family.Application.Users.Queries.GetUserKeys;
using VanaCosmin.Family.Application.Users.Queries.LookupUser;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("users")]
public class UsersController : BaseController
{
    [HttpGet("lookup")]
    [EnableRateLimiting(RateLimitingInitialization.LookupPolicy)]
    [ProducesResponseType(typeof(UserPublicKeysDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType((int)HttpStatusCode.TooManyRequests)]
    public async Task<IActionResult> Lookup([FromQuery] string? email)
    {
        var result = await Mediator.QueryAsync(new LookupUserQuery { Email = email ?? string.Empty });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{userId:guid}/keys")]
    [ProducesResponseType(typeof(UserPublicKeysDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetKeys(Guid userId)
    {
        var result = await Mediator.QueryAsync(new GetUserKeysQuery { UserId = userId });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("deletion-preview")]
    [Authorize(Roles = Roles.GlobalAdministrator)]
    [EnableRateLimiting(RateLimitingInitialization.LookupPolicy)]
    [ProducesResponseType(typeof(UserDeletionPreviewDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType((int)HttpStatusCode.TooManyRequests)]
    public async Task<IActionResult> GetDeletionPreview([FromQuery] string? email)
    {
        var result = await Mediator.QueryAsync(new GetUserDeletionPreviewQuery { Email = email ?? string.Empty });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpDelete("{userId:guid}")]
    [Authorize(Roles = Roles.GlobalAdministrator)]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Delete(Guid userId, [FromBody] UserDeletionDto deletion)
    {
        var response = await Mediator.SendAsync(new DeleteUserCommand { UserId = userId, Deletion = deletion });
        if (response == null)
            return NotFound();
        if (response.IsValid)
            return NoContent();
        return response.Errors.ContainsKey(UserErrors.ConflictKey) ? Conflict(response) : BadRequest(response);
    }
}