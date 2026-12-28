using ArchUnitNET.Domain;
using ArchUnitNET.Loader;
using VanaCosmin.Family.Api.Controllers;
using VanaCosmin.Family.Application.Shared.Dto;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Infrastructure.Bootstrap;
using Assembly = System.Reflection.Assembly;

namespace VanaCosmin.Family.ArchitectureTests;

public abstract class BaseTest
{
    protected static readonly Assembly DomainAssembly = typeof(ApplicationUser).Assembly;
    protected static readonly Assembly ApplicationAssembly = typeof(DropdownElement).Assembly;
    protected static readonly Assembly CommonAssembly = typeof(ICurrentUser).Assembly;
    protected static readonly Assembly InfrastructureAssembly = typeof(ServiceBuilderExtensions).Assembly;
    protected static readonly Assembly PersistenceAssembly = typeof(Persistence.Bootstrap.ServiceBuilderExtensions).Assembly;
    protected static readonly Assembly PresentationAssembly = typeof(AuthController).Assembly;

    protected static readonly Architecture Architecture = new ArchLoader()
        .LoadAssemblies(
            DomainAssembly,
            ApplicationAssembly,
            CommonAssembly,
            InfrastructureAssembly,
            PersistenceAssembly,
            PresentationAssembly)
        .Build();
}