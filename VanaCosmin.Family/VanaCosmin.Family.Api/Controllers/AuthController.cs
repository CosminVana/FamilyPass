using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Api.Filters;
using VanaCosmin.Family.Application.Authentication.Commands.ConfirmEmail;
using VanaCosmin.Family.Application.Authentication.Commands.ForgotPassword;
using VanaCosmin.Family.Application.Authentication.Commands.RefreshSession;
using VanaCosmin.Family.Application.Authentication.Commands.ResendEmailConfirmation;
using VanaCosmin.Family.Application.Authentication.Commands.ResetPassword;
using VanaCosmin.Family.Application.Authentication.Commands.StepUp;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogout;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Queries.GetAccount;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers;

[Route("auth")]
public class AuthController(JwtConfig jwtConfig) : BaseController
{
    public const string RefreshCookieName = RefreshCookie.Name;

    [HttpPost("register")]
    [HashesPassword]
    [ProducesResponseType((int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> Register([FromBody] UserRegistrationCommand userRegistrationCommand)
    {
        var commandResponse = await Mediator.SendAsync(userRegistrationCommand);
        return commandResponse.IsValid ? Ok() : BadRequest(commandResponse);
    }

    [HttpPost("confirm-email")]
    [HashesPassword]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> ConfirmEmail([FromBody] ConfirmEmailCommand command)
    {
        var response = await Mediator.SendAsync(command);
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPost("confirm-email/resend")]
    [ProducesResponseType((int)HttpStatusCode.Accepted)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> ResendEmailConfirmation([FromBody] ResendEmailConfirmationCommand command)
    {
        await Mediator.SendAsync(command);
        return Accepted();
    }

    [HttpPost("login")]
    [HashesPassword]
    [ProducesResponseType(typeof(TokenDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> Login([FromBody] UserLoginCommand userLoginCommand)
    {
        userLoginCommand.DeviceToken = Request.Cookies[DeviceCookie.Name];
        var commandResponse = await Mediator.SendAsync(userLoginCommand);
        if (!commandResponse.IsValid)
            return BadRequest(CommandResponse.Failed(commandResponse.Errors));

        SetRefreshCookie(commandResponse.Result!.RefreshToken);
        if (commandResponse.Result.DeviceToken is { } deviceToken)
            DeviceCookie.Set(Response, jwtConfig, deviceToken);
        return Ok(commandResponse.Result.Token);
    }

    [Authorize]
    [HttpPost("step-up")]
    [HashesPassword]
    [ProducesResponseType(typeof(TokenDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.Unauthorized)]
    public async Task<IActionResult> StepUp([FromBody] StepUpCommand command)
    {
        var response = await Mediator.SendAsync(command);
        return response.IsValid ? Ok(response.Result) : BadRequest(CommandResponse.Failed(response.Errors));
    }

    [HttpPost("forgot-password")]
    [ProducesResponseType((int)HttpStatusCode.Accepted)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordCommand command)
    {
        await Mediator.SendAsync(command);
        return Accepted();
    }

    [HttpPost("reset-password")]
    [HashesPassword]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordCommand command)
    {
        var response = await Mediator.SendAsync(command);
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPost("refresh")]
    [RequireRequestedWithHeader]
    [ProducesResponseType(typeof(TokenDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Unauthorized)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Refresh()
    {
        if (!Request.Cookies.TryGetValue(RefreshCookieName, out var refreshToken) || string.IsNullOrEmpty(refreshToken))
            return Unauthorized(CommandResponse.Failed(RefreshSessionCommandHandler.InvalidSession));

        var commandResponse = await Mediator.SendAsync(new RefreshSessionCommand { RefreshToken = refreshToken });
        if (commandResponse.IsValid)
        {
            SetRefreshCookie(commandResponse.Result!.RefreshToken);
            return Ok(commandResponse.Result.Token);
        }

        var errors = commandResponse.Errors.SelectMany(e => e.Value).ToArray();
        if (errors.Contains(RefreshSessionCommandHandler.ConcurrentRefresh))
            return Conflict(CommandResponse.Failed(errors));

        DeleteRefreshCookie();
        return Unauthorized(CommandResponse.Failed(errors));
    }

    [HttpPost("logout")]
    [RequireRequestedWithHeader]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    public async Task<IActionResult> Logout()
    {
        Request.Cookies.TryGetValue(RefreshCookieName, out var refreshToken);
        await Mediator.SendAsync(new UserLogoutCommand { RefreshToken = refreshToken });

        DeleteRefreshCookie();
        return NoContent();
    }

    [Authorize]
    [HttpGet("current-user-details")]
    [ProducesResponseType(typeof(CurrentUserDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetCurrentUserDetails()
    {
        var response = await Mediator.QueryAsync(new GetAccountQuery());
        if (response == null) return NotFound();
        return Ok(response);
    }

    private void SetRefreshCookie(IssuedRefreshToken refreshToken) => RefreshCookie.Set(Response, jwtConfig, refreshToken);

    private void DeleteRefreshCookie() => RefreshCookie.Delete(Response, jwtConfig);
}