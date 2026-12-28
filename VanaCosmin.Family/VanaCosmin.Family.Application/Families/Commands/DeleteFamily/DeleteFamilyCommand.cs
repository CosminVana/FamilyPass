using FluentValidation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Families.Commands.DeleteFamily;

public class DeleteFamilyCommand : BaseCommand<CommandResponse<FamilyVaultsDto>?>
{
    public Guid FamilyId { get; set; }
}

public class DeleteFamilyCommandValidator : AbstractValidator<DeleteFamilyCommand>
{
    public DeleteFamilyCommandValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
    }
}