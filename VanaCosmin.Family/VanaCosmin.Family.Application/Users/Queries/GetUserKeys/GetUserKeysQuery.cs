using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users.Dto;

namespace VanaCosmin.Family.Application.Users.Queries.GetUserKeys;

public class GetUserKeysQuery : BaseQuery<UserPublicKeysDto?>
{
    public Guid UserId { get; set; }
}

public class GetUserKeysQueryValidator : AbstractValidator<GetUserKeysQuery>
{
    public GetUserKeysQueryValidator()
    {
        RuleFor(e => e.UserId).NotEmpty();
    }
}