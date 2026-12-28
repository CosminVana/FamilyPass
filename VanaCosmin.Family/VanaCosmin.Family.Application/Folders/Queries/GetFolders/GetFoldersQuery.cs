using FluentValidation;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Folders.Queries.GetFolders;

public class GetFoldersQuery : BaseQuery<FolderDto[]?>
{
    public Guid VaultId { get; set; }
}

public class GetFoldersQueryValidator : AbstractValidator<GetFoldersQuery>
{
    public GetFoldersQueryValidator()
    {
        RuleFor(e => e.VaultId).NotEmpty();
    }
}