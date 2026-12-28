using FluentValidation;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Activity.Queries.GetAccountActivity;

public class GetAccountActivityQuery : BaseQuery<ActivityPageDto>
{
    public string? Type { get; set; }

    public DateTime? Before { get; set; }

    public int Take { get; set; } = ActivityEntries.DefaultTake;
}

public class GetAccountActivityQueryValidator : AbstractValidator<GetAccountActivityQuery>
{
    public GetAccountActivityQueryValidator()
    {
        RuleFor(e => e.Type).Must(type => ActivityCategories.IsFilter(ActivityCategories.Account, type));
        RuleFor(e => e.Take).InclusiveBetween(1, ActivityEntries.MaxTake);
    }
}