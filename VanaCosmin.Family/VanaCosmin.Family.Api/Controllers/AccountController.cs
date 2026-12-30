using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Api.Filters;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.ChangeMasterPassword;
using VanaCosmin.Family.Application.Account.Commands.ConfirmEmailChange;
using VanaCosmin.Family.Application.Account.Commands.DeleteAccount;
using VanaCosmin.Family.Application.Account.Commands.ReportActivity;
using VanaCosmin.Family.Application.Account.Commands.RequestEmailChange;
using VanaCosmin.Family.Application.Account.Commands.RevokeOtherSessions;
using VanaCosmin.Family.Application.Account.Commands.RevokeSession;
using VanaCosmin.Family.Application.Account.Commands.RotateAccountKeys;
using VanaCosmin.Family.Application.Account.Commands.UpdateAccount;
using VanaCosmin.Family.Application.Account.Commands.UpdateContacts;
using VanaCosmin.Family.Application.Account.Commands.UpdatePreferences;
using VanaCosmin.Family.Application.Account.Commands.UpgradeKdf;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccount;
using VanaCosmin.Family.Application.Account.Queries.GetAccountDeletionBlockers;
using VanaCosmin.Family.Application.Account.Queries.GetAccountKeys;
using VanaCosmin.Family.Application.Account.Queries.GetPreferences;
using VanaCosmin.Family.Application.Account.Queries.GetSessions;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Queries.GetAccountActivity;
using VanaCosmin.Family.Application.Authentication.Commands.ChangePassword;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("account")]
public class AccountController(JwtConfig jwtConfig) : BaseController
{
    [HttpGet("deletion-blockers")]
    [ProducesResponseType(typeof(AccountDeletionBlockersDto), (int)HttpStatusCode.OK)]
    public async Task<IActionResult> GetDeletionBlockers() => Ok(await Mediator.QueryAsync(new GetAccountDeletionBlockersQuery()));

    [HttpDelete]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType(typeof(CommandResponse<AccountDeletionBlockersDto>), (int)HttpStatusCode.Conflict)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Delete()
    {
        var response = await Mediator.SendAsync(new DeleteAccountCommand());
        if (response is null) return NotFound();
        if (!response.IsValid) return Conflict(response);
        RefreshCookie.Delete(Response, jwtConfig);
        return NoContent();
    }

    [HttpGet]
    [ProducesResponseType(typeof(AccountDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Get()
    {
        var result = await Mediator.QueryAsync(new GetAccountQuery());
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPut]
    [ProducesResponseType(typeof(AccountDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Update([FromBody] UpdateAccountDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateAccountCommand { Account = dto });
        if (response == null) return NotFound();
        return response.IsValid ? Ok(response.Result) : BadRequest(response);
    }

    [HttpPost("email-change")]
    [ProducesResponseType(typeof(AccountDto), (int)HttpStatusCode.Accepted)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> RequestEmailChange([FromBody] EmailChangeDto dto)
    {
        var response = await Mediator.SendAsync(new RequestEmailChangeCommand { Change = dto });
        if (response == null) return NotFound();
        return response.IsValid ? Accepted(response.Result) : BadRequest(response);
    }

    [HttpPost("email-change/confirm")]
    [ProducesResponseType(typeof(AccountDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> ConfirmEmailChange([FromBody] ConfirmEmailChangeDto dto)
    {
        var response = await Mediator.SendAsync(new ConfirmEmailChangeCommand { Confirmation = dto });
        if (response == null) return NotFound();
        return response.IsValid ? Ok(response.Result) : BadRequest(response);
    }

    [HttpGet("keys")]
    [ProducesResponseType(typeof(AccountKeysDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetKeys()
    {
        var result = await Mediator.QueryAsync(new GetAccountKeysQuery());
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("preferences")]
    [ProducesResponseType(typeof(UserPreferencesDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetPreferences()
    {
        var result = await Mediator.QueryAsync(new GetPreferencesQuery());
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPut("password")]
    [HashesPassword]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordCommand command)
    {
        var response = await Mediator.SendAsync(command);
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPut("preferences")]
    [ProducesResponseType(typeof(UserPreferencesDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    public async Task<IActionResult> UpdatePreferences([FromBody] UserPreferencesDto dto)
    {
        var response = await Mediator.SendAsync(new UpdatePreferencesCommand { Preferences = dto });
        return response.IsValid ? Ok(response.Result) : BadRequest(response);
    }

    [HttpGet("sessions")]
    [ProducesResponseType(typeof(IReadOnlyList<SessionDto>), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(SessionsSummaryDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetSessions([FromQuery] bool summary = false)
    {
        object? result = summary
            ? await Mediator.QueryAsync(new GetSessionsSummaryQuery())
            : await Mediator.QueryAsync(new GetSessionsQuery());
        return result != null ? Ok(result) : NotFound();
    }

    [HttpDelete("sessions/{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> RevokeSession(Guid id)
    {
        var response = await Mediator.SendAsync(new RevokeSessionCommand { SessionId = id });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpDelete("sessions")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    public async Task<IActionResult> RevokeOtherSessions([FromQuery] string? except)
    {
        var response = await Mediator.SendAsync(new RevokeOtherSessionsCommand { Except = except });
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPut("contacts")]
    [RequestSizeLimit(UpdateContactsCommand.MaxRequestBytes)]
    [ProducesResponseType(typeof(ContactsDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType(typeof(CommandResponse<ContactsDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> UpdateContacts([FromBody] ContactsWriteDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateContactsCommand { Contacts = dto });
        if (response.IsValid) return Ok(response.Result);
        return response.Errors?.ContainsKey(AccountErrors.ConflictKey) == true ? Conflict(response) : BadRequest(response);
    }

    [HttpPut("keys/master-password")]
    [ProducesResponseType(typeof(MasterPasswordVersionDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> ChangeMasterPassword([FromBody] MasterPasswordWrapDto dto) =>
        WrapResult(await Mediator.SendAsync(new ChangeMasterPasswordCommand { Wrap = dto }));

    [HttpPut("keys/kdf-upgrade")]
    [ProducesResponseType(typeof(MasterPasswordVersionDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> UpgradeKdf([FromBody] MasterPasswordWrapDto dto) =>
        WrapResult(await Mediator.SendAsync(new UpgradeKdfCommand { Wrap = dto }));

    [HttpPost("keys/rotate")]
    [RequestSizeLimit(AccountErrors.MaxKeyRotationRequestBytes)]
    [ProducesResponseType(typeof(AccountKeyVersionDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> RotateKeys([FromBody] AccountKeyRotationDto dto)
    {
        var response = await Mediator.SendAsync(new RotateAccountKeysCommand { Rotation = dto });
        if (response is null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return response.Errors?.ContainsKey(AccountErrors.ConflictKey) == true ? Conflict(response) : BadRequest(response);
    }

    private IActionResult WrapResult(CommandResponse<MasterPasswordVersionDto>? response)
    {
        if (response is null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return response.Errors?.ContainsKey(AccountErrors.ConflictKey) == true ? Conflict(response) : BadRequest(response);
    }

    [HttpGet("activity")]
    [ProducesResponseType(typeof(ActivityPageDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.BadRequest)]
    public async Task<IActionResult> GetActivity([FromQuery] string? type, [FromQuery] DateTime? before, [FromQuery] int take = 50) =>
        Ok(await Mediator.QueryAsync(new GetAccountActivityQuery { Type = type, Before = before, Take = take }));

    [HttpPost("activity")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    public async Task<IActionResult> ReportActivity([FromBody] ReportActivityCommand command)
    {
        var response = await Mediator.SendAsync(command);
        return response.IsValid ? NoContent() : BadRequest(response);
    }
}