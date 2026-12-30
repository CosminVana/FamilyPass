namespace VanaCosmin.Family.Application.Authentication.Dto;

public class CurrentUserDto
{
    public Guid Id { get; set; }
    public string? Email { get; set; }
    public string[] Roles { get; set; } = [];
}