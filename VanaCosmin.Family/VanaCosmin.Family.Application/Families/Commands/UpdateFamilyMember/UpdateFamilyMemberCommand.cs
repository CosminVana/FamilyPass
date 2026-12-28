using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.UpdateFamilyMember;

public class UpdateFamilyMemberCommand : BaseCommand<CommandResponse?>
{
    public Guid FamilyId { get; set; }
    public Guid UserId { get; set; }
    public FamilyMemberUpdateDto Member { get; set; } = new();
}

public class UpdateFamilyMemberCommandValidator : AbstractValidator<UpdateFamilyMemberCommand>
{
    public UpdateFamilyMemberCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.UserId).NotEmpty();
        RuleFor(e => e.Member).NotNull();
        RuleFor(e => e.Member.Role)
            .Must(role => role is FamilyRole.Admin or FamilyRole.Member)
            .WithMessage(FamilyErrors.Role)
            .When(e => e.Member is not null);
    }
}