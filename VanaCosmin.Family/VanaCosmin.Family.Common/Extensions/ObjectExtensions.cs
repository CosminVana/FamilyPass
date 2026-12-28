using System.Text.Json;

namespace VanaCosmin.Family.Common.Extensions;

public static class ObjectExtensions
{
    public static string ToJsonString(this object input)
    {
        return JsonSerializer.Serialize(input);
    }
}