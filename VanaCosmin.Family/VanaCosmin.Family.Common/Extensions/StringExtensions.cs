using System.Text.Json;

namespace VanaCosmin.Family.Common.Extensions;

public static class StringExtensions
{
    public static T? JsonDeserialize<T>(this string input)
    {
        return JsonSerializer.Deserialize<T>(input);
    }
}