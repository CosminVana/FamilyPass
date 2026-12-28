using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class RacingContext(DbContextOptions<ApplicationDbContext> options, Action beforeSave) : ApplicationDbContext(options)
{
    private bool _raced;

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        if (!_raced)
        {
            _raced = true;
            beforeSave();
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}