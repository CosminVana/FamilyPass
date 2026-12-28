namespace VanaCosmin.Family.Application.Shared.Dto;

public record DropdownElement
{
    public string Id { get; set; } = string.Empty;
    public string Text { get; set; } = string.Empty;
}

public record DropdownElement<T> : DropdownElement
{
    public T? Details { get; set; }
}