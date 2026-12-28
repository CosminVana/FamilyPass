using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public class RegistrationConfig
{
    public const string SectionName = "RegistrationConfig";

    public RegistrationConfig()
    {
    }

    public RegistrationConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public bool AutoConfirmEmail { get; set; }

    public void Validate(bool allowAutoConfirm)
    {
        if (AutoConfirmEmail && !allowAutoConfirm)
            throw new InvalidOperationException($"{SectionName}:AutoConfirmEmail is only allowed in Development.");
    }
}