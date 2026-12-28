using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Application.Folders;
using VanaCosmin.Family.Application.Folders.Commands.CreateFolder;
using VanaCosmin.Family.Application.Folders.Commands.DeleteFolder;
using VanaCosmin.Family.Application.Folders.Commands.UpdateFolder;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Folders.Queries.GetFolders;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("vaults/{vaultId:guid}/folders")]
public class FoldersController : BaseController
{
    [HttpGet]
    [ProducesResponseType(typeof(FolderDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetAll(Guid vaultId)
    {
        var result = await Mediator.QueryAsync(new GetFoldersQuery { VaultId = vaultId });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost]
    [ProducesResponseType(typeof(FolderDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Create(Guid vaultId, [FromBody] FolderWriteDto dto)
    {
        var response = await Mediator.SendAsync(new CreateFolderCommand { VaultId = vaultId, Folder = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return StatusCode((int)HttpStatusCode.Created, response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType(typeof(FolderDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<FolderDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Update(Guid vaultId, Guid id, [FromBody] FolderUpdateDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateFolderCommand { VaultId = vaultId, Id = id, Folder = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Delete(Guid vaultId, Guid id)
    {
        var response = await Mediator.SendAsync(new DeleteFolderCommand { VaultId = vaultId, Id = id });
        if (response == null) return NotFound();
        if (response.IsValid) return NoContent();
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    private static bool IsConflict(CommandResponse response) => response.Errors?.ContainsKey(FolderErrors.ConflictKey) == true;
}