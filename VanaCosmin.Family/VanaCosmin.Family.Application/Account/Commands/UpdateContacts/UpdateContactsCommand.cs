using FluentValidation;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Account.Commands.UpdateContacts;

public class UpdateContactsCommand : BaseCommand<CommandResponse<ContactsDto>>
{
    public const int MaxEncryptedContactsLength = 256 * 1024;

    public const int MaxRequestBytes = (MaxEncryptedContactsLength + 2) / 3 * 4 + 4 * 1024;

    public const int RowVersionLength = 8;

    public ContactsWriteDto Contacts { get; set; } = new();
}

public class UpdateContactsCommandValidator : AbstractValidator<UpdateContactsCommand>
{
    public UpdateContactsCommandValidator()
    {
        RuleFor(e => e.Contacts).NotNull();
        RuleFor(e => e.Contacts.EncryptedContacts)
            .Must(blob => blob is not null && CryptoBlob.IsValidPayload(blob, UpdateContactsCommand.MaxEncryptedContactsLength))
            .WithMessage($"The contacts must be an encrypted blob of at most {UpdateContactsCommand.MaxEncryptedContactsLength} bytes.")
            .When(e => e.Contacts is not null);
        RuleFor(e => e.Contacts.ExpectedRowVersion)
            .Must(version => version is not null && version.Length == UpdateContactsCommand.RowVersionLength)
            .WithMessage("The row version is required.")
            .When(e => e.Contacts is not null);
    }
}