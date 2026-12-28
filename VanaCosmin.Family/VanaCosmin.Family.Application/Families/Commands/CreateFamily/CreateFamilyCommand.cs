using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.CreateFamily;

public class CreateFamilyCommand : BaseCommand<CommandResponse<FamilyDto>>
{
    public CreateFamilyDto Family { get; set; } = new();
}

public class CreateFamilyCommandValidator : AbstractValidator<CreateFamilyCommand>
{
    public CreateFamilyCommandValidator()
    {
        RuleFor(e => e.Family).NotNull();
        RuleFor(e => e.Family.Name)
            .Must(name => !string.IsNullOrWhiteSpace(name) && name.Trim().Length <= FamilyErrors.MaxNameLength)
            .WithMessage(FamilyErrors.Name)
            .When(e => e.Family is not null);
    }
}