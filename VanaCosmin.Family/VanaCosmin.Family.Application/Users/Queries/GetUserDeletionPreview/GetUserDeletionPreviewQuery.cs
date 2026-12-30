using FluentValidation;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Queries.LookupUser;

namespace VanaCosmin.Family.Application.Users.Queries.GetUserDeletionPreview;

public class GetUserDeletionPreviewQuery : BaseQuery<UserDeletionPreviewDto?>
{
    public string Email { get; set; } = string.Empty;
}

public class GetUserDeletionPreviewQueryValidator : AbstractValidator<GetUserDeletionPreviewQuery>
{
    public GetUserDeletionPreviewQueryValidator()
    {
        RuleFor(e => e.Email).NotEmpty().MaximumLength(LookupUserQuery.MaxEmailLength).EmailAddress();
    }
}