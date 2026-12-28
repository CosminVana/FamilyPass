using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Queries.GetUserKeys;
using VanaCosmin.Family.Application.Users.Queries.LookupUser;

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
}