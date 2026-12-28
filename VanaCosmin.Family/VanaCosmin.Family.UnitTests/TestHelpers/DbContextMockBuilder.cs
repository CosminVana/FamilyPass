using Microsoft.EntityFrameworkCore;
using MockQueryable.NSubstitute;
using NSubstitute;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public class DbContextMockBuilder<TContext> where TContext : class
{
    private readonly TContext _context = Substitute.For<TContext>();
    private readonly Dictionary<Type, object> _sets = [];

    public DbContextMockBuilder<TContext> With<TEntity>(Func<TContext, DbSet<TEntity>> selector, IEnumerable<TEntity> data)
        where TEntity : class
    {
        var set = data.ToList().BuildMockDbSet();
        _sets[typeof(TEntity)] = set;
        selector(_context).Returns(set);
        return this;
    }

    public DbSet<TEntity> Set<TEntity>() where TEntity : class => (DbSet<TEntity>)_sets[typeof(TEntity)];

    public TContext Build() => _context;
}

public class DbContextMockBuilder : DbContextMockBuilder<IApplicationDbContext>
{
    public new DbContextMockBuilder With<TEntity>(Func<IApplicationDbContext, DbSet<TEntity>> selector, IEnumerable<TEntity> data)
        where TEntity : class
    {
        base.With(selector, data);
        return this;
    }
}