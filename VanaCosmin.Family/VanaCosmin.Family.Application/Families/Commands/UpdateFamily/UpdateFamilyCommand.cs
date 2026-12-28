using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.UpdateFamily;

public class UpdateFamilyCommand : BaseCommand<CommandResponse<FamilyDto>?>
{
    public Guid FamilyId { get; set; }
    public UpdateFamilyDto Family { get; set; } = new();
}

public class UpdateFamilyCommandValidator : AbstractValidator<UpdateFamilyCommand>
{
    public UpdateFamilyCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.Family).NotNull();
        RuleFor(e => e.Family.Name)
            .Must(name => !string.IsNullOrWhiteSpace(name) && name.Trim().Length <= FamilyErrors.MaxNameLength)
            .WithMessage(FamilyErrors.Name)
            .When(e => e.Family is not null);
        RuleFor(e => e.Family.RowVersion).NotEmpty().When(e => e.Family is not null);
    }
}