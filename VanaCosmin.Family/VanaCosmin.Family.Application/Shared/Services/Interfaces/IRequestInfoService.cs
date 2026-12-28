namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IRequestInfoService
{
    string? IpAddress { get; }

    string? UserAgent { get; }
}