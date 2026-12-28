using System.Collections;
using System.Diagnostics.CodeAnalysis;

namespace VanaCosmin.Family.Common.Extensions;

public static class IEnumerableExtensions
{
    public static bool IsNullOrEmpty([NotNullWhen(false)] this IEnumerable? enumerable) => enumerable == null || !enumerable.GetEnumerator().MoveNext();

    public static IEnumerable<TCollection> NotIn<TCollection, TKey>(this IEnumerable<TCollection> source,
        IEnumerable<TCollection> destination, Func<TCollection, TKey> keySelector)
    {
        var destinationKeys = destination.Select(keySelector).ToHashSet();
        return source.Where(s => !destinationKeys.Contains(keySelector(s)));
    }

    public static IEnumerable<TCollection> In<TCollection, TKey>(this IEnumerable<TCollection> source,
        IEnumerable<TCollection> destination, Func<TCollection, TKey> keySelector)
    {
        IEnumerable<TCollection> inDestination = from s in source
                                                 join d in destination
                                                     on keySelector(s) equals keySelector(d)
                                                 select s;

        return inDestination;
    }

    public static IEnumerable<TSourceCollection> In<TSourceCollection, TDestinationCollection, TKey>(this IEnumerable<TSourceCollection> source,
        IEnumerable<TDestinationCollection> destination, Func<TSourceCollection, TKey> sourceKeySelector, Func<TDestinationCollection, TKey> destKeySelector)
    {
        IEnumerable<TSourceCollection> In = from s in source
                                            join d in destination
                                                on sourceKeySelector(s) equals destKeySelector(d)
                                            select s;

        return In;
    }

    public static IEnumerable<TSourceCollection> NotIn<TSourceCollection, TDestinationCollection, TKey>(this IEnumerable<TSourceCollection> source,
        IEnumerable<TDestinationCollection> destination, Func<TSourceCollection, TKey> sourceKeySelector, Func<TDestinationCollection, TKey> destKeySelector)
    {
        var destinationKeys = destination.Select(destKeySelector).ToHashSet();
        return source.Where(s => !destinationKeys.Contains(sourceKeySelector(s)));
    }
}