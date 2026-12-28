using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users.Dto;

namespace VanaCosmin.Family.Application.Users.Queries.LookupUser;

public class LookupUserQuery : BaseQuery<UserPublicKeysDto?>
{
    public const int MaxEmailLength = 256;

    public string Email { get; set; } = string.Empty;
}

public class LookupUserQueryValidator : AbstractValidator<LookupUserQuery>
{
    public LookupUserQueryValidator()
    {
        RuleFor(e => e.Email).NotEmpty().MaximumLength(LookupUserQuery.MaxEmailLength).EmailAddress();
    }
}