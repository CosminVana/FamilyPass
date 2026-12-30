using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Bootstrap;

namespace VanaCosmin.Family.Api.Initialization;

public static class EmailAndAuditInitialization
{
    public static void ConfigureEmailAndAudit(this WebApplicationBuilder builder)
    {
        var emailConfig = new EmailConfig(builder.Configuration);
        if (!Path.IsPathRooted(emailConfig.PickupDirectory))
            emailConfig.PickupDirectory = Path.Combine(builder.Environment.ContentRootPath, emailConfig.PickupDirectory);
        builder.Services.RegisterEmail(emailConfig);

        var emailLimitsConfig = new EmailLimitsConfig(builder.Configuration);
        emailLimitsConfig.Validate();
        builder.Services.AddSingleton(emailLimitsConfig);

        var frontendConfig = new FrontendConfig(builder.Configuration);
        frontendConfig.Validate();
        builder.Services.AddSingleton(frontendConfig);

        var auditConfig = new AuditConfig(builder.Configuration);
        auditConfig.Validate();
        builder.Services.AddSingleton(auditConfig);
    }
}