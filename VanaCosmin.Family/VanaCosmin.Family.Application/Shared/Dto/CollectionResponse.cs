namespace VanaCosmin.Family.Application.Shared.Dto;

public class CollectionResponse<T>(List<T> records, int count, int pageIndex, int pageSize)
{
    public List<T> Records { get; init; } = records;
    public int Count { get; init; } = count;
    public int TotalPages { get; init; } = (int)Math.Ceiling(count / (double)pageSize);
    public int PageIndex { get; init; } = pageIndex;
    public int PageSize { get; init; } = pageSize;

    public bool HasPreviousPage => PageIndex > 1;
    public bool HasNextPage => PageIndex < TotalPages;
}