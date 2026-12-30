using System.Text.Json.Nodes;

namespace VanaCosmin.Family.Application.Shared.Audit;

public static class AuditPersonalData
{
    public const string DeviceNameProperty = "deviceName";

    private static readonly string[] Properties = [DeviceNameProperty, "email"];

    public static string RemoveFrom(string details)
    {
        if (JsonNode.Parse(details) is not JsonObject json)
            return details;
        var changed = false;
        foreach (var property in Properties)
            changed |= json.Remove(property);
        return changed ? json.ToJsonString() : details;
    }
}