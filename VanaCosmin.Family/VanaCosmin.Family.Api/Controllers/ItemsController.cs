using Cortex.Mediator;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using VanaCosmin.Family.Api.Controllers.Base;
using VanaCosmin.Family.Application.Items;
using VanaCosmin.Family.Application.Items.Commands.CreateItem;
using VanaCosmin.Family.Application.Items.Commands.EmptyTrash;
using VanaCosmin.Family.Application.Items.Commands.MoveItem;
using VanaCosmin.Family.Application.Items.Commands.PurgeItem;
using VanaCosmin.Family.Application.Items.Commands.RestoreItem;
using VanaCosmin.Family.Application.Items.Commands.SetItemFavorite;
using VanaCosmin.Family.Application.Items.Commands.TrashItem;
using VanaCosmin.Family.Application.Items.Commands.UpdateItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Queries.GetItem;
using VanaCosmin.Family.Application.Items.Queries.GetItemRevisions;
using VanaCosmin.Family.Application.Items.Queries.GetItems;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Api.Controllers;

[Authorize]
[Route("vaults/{vaultId:guid}/items")]
public class ItemsController : BaseController
{
    [HttpGet]
    [ProducesResponseType(typeof(ItemDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetAll(Guid vaultId, [FromQuery] bool deleted = false)
    {
        var result = await Mediator.QueryAsync(new GetItemsQuery { VaultId = vaultId, Deleted = deleted });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(ItemDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetById(Guid vaultId, Guid id)
    {
        var result = await Mediator.QueryAsync(new GetItemQuery { VaultId = vaultId, Id = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpGet("{id:guid}/revisions")]
    [ProducesResponseType(typeof(ItemRevisionDto[]), (int)HttpStatusCode.OK)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> GetRevisions(Guid vaultId, Guid id)
    {
        var result = await Mediator.QueryAsync(new GetItemRevisionsQuery { VaultId = vaultId, Id = id });
        return result != null ? Ok(result) : NotFound();
    }

    [HttpPost]
    [ProducesResponseType(typeof(ItemDto), (int)HttpStatusCode.Created)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Create(Guid vaultId, [FromBody] ItemWriteDto dto)
    {
        var response = await Mediator.SendAsync(new CreateItemCommand { VaultId = vaultId, Item = dto });
        if (response == null) return NotFound();
        if (response.IsValid)
            return CreatedAtAction(nameof(GetById), new { vaultId, id = response.Result!.Id }, response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType(typeof(ItemDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse<ItemDto>), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Update(Guid vaultId, Guid id, [FromBody] ItemUpdateDto dto)
    {
        var response = await Mediator.SendAsync(new UpdateItemCommand { VaultId = vaultId, Id = id, Item = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    [HttpDelete]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> EmptyTrash(Guid vaultId, [FromQuery] bool deleted = false)
    {
        var response = await Mediator.SendAsync(new EmptyTrashCommand { VaultId = vaultId, Deleted = deleted });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Delete(Guid vaultId, Guid id, [FromQuery] bool permanent = false)
    {
        var response = permanent
            ? await Mediator.SendAsync(new PurgeItemCommand { VaultId = vaultId, Id = id })
            : await Mediator.SendAsync(new TrashItemCommand { VaultId = vaultId, Id = id });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPost("{id:guid}/restore")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> Restore(Guid vaultId, Guid id)
    {
        var response = await Mediator.SendAsync(new RestoreItemCommand { VaultId = vaultId, Id = id });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPut("{id:guid}/favorite")]
    [ProducesResponseType((int)HttpStatusCode.NoContent)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    public async Task<IActionResult> SetFavorite(Guid vaultId, Guid id, [FromBody] ItemFavoriteDto dto)
    {
        var response = await Mediator.SendAsync(new SetItemFavoriteCommand { VaultId = vaultId, Id = id, IsFavorite = dto.IsFavorite });
        if (response == null) return NotFound();
        return response.IsValid ? NoContent() : BadRequest(response);
    }

    [HttpPost("/items/{id:guid}/move")]
    [ProducesResponseType(typeof(ItemDto), (int)HttpStatusCode.OK)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.BadRequest)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Forbidden)]
    [ProducesResponseType((int)HttpStatusCode.NotFound)]
    [ProducesResponseType(typeof(CommandResponse), (int)HttpStatusCode.Conflict)]
    public async Task<IActionResult> Move(Guid id, [FromBody] ItemMoveDto dto)
    {
        var response = await Mediator.SendAsync(new MoveItemCommand { Id = id, Move = dto });
        if (response == null) return NotFound();
        if (response.IsValid) return Ok(response.Result);
        return IsConflict(response) ? Conflict(response) : BadRequest(response);
    }

    private static bool IsConflict(CommandResponse response) => response.Errors?.ContainsKey(ItemErrors.ConflictKey) == true;
}