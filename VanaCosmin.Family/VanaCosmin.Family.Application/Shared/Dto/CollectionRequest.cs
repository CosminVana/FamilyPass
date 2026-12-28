namespace VanaCosmin.Family.Application.Shared.Dto;

public class CollectionRequest
{
    public int PageIndex { get; init; } = 1;
    public int PageSize { get; init; } = 20;
    public string? Sort { get; init; }
    public string? SortDirection { get; init; }
}

public class CollectionRequest<TFilter> : CollectionRequest
{
    public TFilter? Filter { get; init; }
}