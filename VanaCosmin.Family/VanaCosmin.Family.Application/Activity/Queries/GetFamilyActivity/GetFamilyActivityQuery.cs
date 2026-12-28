using FluentValidation;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;

public class GetFamilyActivityQuery : BaseQuery<ActivityPageDto?>
{
    public Guid FamilyId { get; set; }

    public string? Type { get; set; }

    public DateTime? Before { get; set; }
    public int Take { get; set; } = ActivityEntries.DefaultTake;
}

public class GetFamilyActivityQueryValidator : AbstractValidator<GetFamilyActivityQuery>
{
    public GetFamilyActivityQueryValidator()
    {
        RuleFor(e => e.FamilyId).NotEmpty();
        RuleFor(e => e.Type).Must(type => ActivityCategories.IsFilter(ActivityCategories.Family, type));
        RuleFor(e => e.Take).InclusiveBetween(1, ActivityEntries.MaxTake);
    }
}