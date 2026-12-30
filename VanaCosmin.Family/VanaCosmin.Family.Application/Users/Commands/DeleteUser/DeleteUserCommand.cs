using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users.Dto;

namespace VanaCosmin.Family.Application.Users.Commands.DeleteUser;

[RequiresStepUp]
[SendsEmail(EmailKind.Notification)]
public class DeleteUserCommand : BaseCommand<CommandResponse?>
{
    public Guid UserId { get; set; }
    public UserDeletionDto Deletion { get; set; } = new();
}

public class DeleteUserCommandValidator : AbstractValidator<DeleteUserCommand>
{
    public DeleteUserCommandValidator()
    {
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Deletion.NewFamilyOwners)
            .Must(owners => owners is not null
                && owners.All(o => o is not null && o.FamilyId != Guid.Empty && o.NewOwnerId != Guid.Empty)
                && owners.DistinctBy(o => o.FamilyId).Count() == owners.Count)
            .WithName(nameof(UserDeletionDto.NewFamilyOwners))
            .WithMessage(UserErrors.NewFamilyOwners);
    }
}