using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.UserLogout;

[AuthKeyExempt]
public class UserLogoutCommand : BaseCommand<CommandResponse>
{
    public string? RefreshToken { get; set; }
}