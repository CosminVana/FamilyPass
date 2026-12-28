using Microsoft.Extensions.Configuration;

namespace VanaCosmin.Family.Common.Configuration;

public enum EmailDeliveryMethod
{
    PickupDirectory,
    Smtp,
}

public class EmailConfig
{
    public const string SectionName = "EmailConfig";

    public EmailConfig()
    {
    }

    public EmailConfig(IConfiguration configuration)
    {
        configuration.GetSection(SectionName).Bind(this);
    }

    public EmailDeliveryMethod DeliveryMethod { get; set; } = EmailDeliveryMethod.Smtp;
    public string SenderAddress { get; set; } = string.Empty;
    public string SenderName { get; set; } = "Family Vault";

    public string PickupDirectory { get; set; } = "App_Data/Emails";

    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;

    public bool EnableSsl { get; set; } = true;

    public string? UserName { get; set; }

    public string? Password { get; set; }

    public void Validate()
    {
        if (string.IsNullOrWhiteSpace(SenderAddress))
            throw new InvalidOperationException($"{SectionName}:SenderAddress is required.");

        if (DeliveryMethod == EmailDeliveryMethod.Smtp && (string.IsNullOrWhiteSpace(Host) || Port <= 0))
            throw new InvalidOperationException($"{SectionName}:Host and {SectionName}:Port are required for SMTP delivery.");

        if (DeliveryMethod == EmailDeliveryMethod.Smtp && !string.IsNullOrEmpty(UserName) && string.IsNullOrEmpty(Password))
            throw new InvalidOperationException(
                $"{SectionName}:Password is missing. Set the SMTP key as a secret (user-secrets or the {SectionName}__Password environment variable).");

        if (DeliveryMethod == EmailDeliveryMethod.PickupDirectory && string.IsNullOrWhiteSpace(PickupDirectory))
            throw new InvalidOperationException($"{SectionName}:PickupDirectory is required for pickup-directory delivery.");
    }
}