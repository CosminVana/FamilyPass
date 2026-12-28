using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class EmailConfirmationService(
    UserManager<ApplicationUser> userManager,
    IEmailService emailService,
    FrontendConfig frontendConfig)
{
    public const string ConfirmPath = "/confirm-email";

    public async Task EnqueueAsync(ApplicationUser user)
    {
        if (user.Email is null)
            return;

        var token = await userManager.GenerateEmailConfirmationTokenAsync(user);
        var link = frontendConfig.Link(ConfirmPath, [new("userId", user.Id.ToString()), new("token", token)]);
        emailService.Enqueue(EmailTemplates.ConfirmEmail(user.Email, link));
    }
}