using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Account.Commands.UpdateContacts;

public class UpdateContactsCommandHandler(IApplicationDbContext applicationDbContext)
    : ICommandHandler<UpdateContactsCommand, CommandResponse<ContactsDto>>
{
    public async Task<CommandResponse<ContactsDto>> Handle(UpdateContactsCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var keys = await applicationDbContext.UserKeys.SingleOrDefaultAsync(k => k.UserId == userId, cancellationToken)
            ?? throw new UnauthorizedAccessException("Sign in to continue.");

        var dto = request.Contacts;
        if (!keys.RowVersion.AsSpan().SequenceEqual(dto.ExpectedRowVersion))
            return Conflict(new ContactsDto { EncryptedContacts = keys.EncryptedContacts, RowVersion = keys.RowVersion });

        keys.EncryptedContacts = dto.EncryptedContacts;

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            var current = await applicationDbContext.UserKeys.AsNoTracking()
                .Where(k => k.UserId == userId)
                .Select(k => new ContactsDto { EncryptedContacts = k.EncryptedContacts, RowVersion = k.RowVersion })
                .SingleAsync(cancellationToken);
            return Conflict(current);
        }

        return CommandResponse<ContactsDto>.Ok(new ContactsDto { EncryptedContacts = keys.EncryptedContacts, RowVersion = keys.RowVersion });
    }

    private static CommandResponse<ContactsDto> Conflict(ContactsDto current) =>
        CommandResponse<ContactsDto>.Failed([new ValidationFailure(AccountErrors.ConflictKey, AccountErrors.ContactsConflict)], current);
}