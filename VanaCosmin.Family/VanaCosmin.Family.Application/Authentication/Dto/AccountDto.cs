namespace VanaCosmin.Family.Application.Authentication.Dto;

public class AccountDto
{
    public Guid Id { get; set; }
    public string? Email { get; set; }
    public string[] Roles { get; set; } = [];
}