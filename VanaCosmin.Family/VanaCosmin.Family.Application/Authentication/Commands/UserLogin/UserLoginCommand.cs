using FluentValidation;
using System.Text.Json.Serialization;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserLogin;

[AuthKeyExempt]
public class UserLoginCommand : BaseCommand<CommandResponse<AuthenticationResultDto>>
{
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;

    public string? DeviceName { get; set; }

    [JsonIgnore]
    public string? DeviceToken { get; set; }
}

public class UserLoginCommandValidator : AbstractValidator<UserLoginCommand>
{
    public UserLoginCommandValidator()
    {
        RuleFor(e => e.Email).NotEmpty().EmailAddress();
        RuleFor(e => e.Password).NotEmpty();
        RuleFor(e => e.DeviceName).MaximumLength(Services.RefreshTokenService.MaxDeviceNameLength);
    }
}