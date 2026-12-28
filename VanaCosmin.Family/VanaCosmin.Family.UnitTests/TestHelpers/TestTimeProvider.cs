namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class TestTimeProvider(DateTimeOffset now) : TimeProvider
{
    public static readonly DateTimeOffset Default = new(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);

    public TestTimeProvider() : this(Default)
    {
    }

    public DateTimeOffset Now { get; set; } = now;

    public override DateTimeOffset GetUtcNow() => Now;

    public void Advance(TimeSpan by) => Now += by;
}