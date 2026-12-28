using ArchUnitNET.Domain;
using ArchUnitNET.MSTestV4;
using VanaCosmin.Family.ArchitectureTests;
using static ArchUnitNET.Fluent.ArchRuleDefinition;

namespace ArchitectureTests;

[TestClass]
public class LayerTests : BaseTest
{
    private static readonly IObjectProvider<IType> DomainLayer =
        Types().That().ResideInAssembly(DomainAssembly).As("Domain Layer");

    private static readonly IObjectProvider<IType> ApplicationLayer =
        Types().That().ResideInAssembly(ApplicationAssembly).As("Application Layer");

    private static readonly IObjectProvider<IType> CommonLayer =
        Types().That().ResideInAssembly(CommonAssembly).As("Common Layer");

    private static readonly IObjectProvider<IType> InfrastructureLayer =
        Types().That().ResideInAssembly(InfrastructureAssembly).As("Infrastructure Layer");

    private static readonly IObjectProvider<IType> PersistenceLayer =
        Types().That().ResideInAssembly(PersistenceAssembly).As("Persistence Layer");

    private static readonly IObjectProvider<IType> PresentationLayer =
        Types().That().ResideInAssembly(PresentationAssembly).As("Presentation Layer");

    [TestMethod]
    public void DomainLayer_ShouldNotDependOn_ApplicationLayer()
    {
        Types().That().Are(DomainLayer).Should().NotDependOnAny(ApplicationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void DomainLayer_ShouldNotDependOn_CommonLayer()
    {
        Types().That().Are(DomainLayer).Should().NotDependOnAny(CommonLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void DomainLayer_ShouldNotDependOn_InfrastructureLayer()
    {
        Types().That().Are(DomainLayer).Should().NotDependOnAny(InfrastructureLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void DomainLayer_ShouldNotDependOn_PersistenceLayer()
    {
        Types().That().Are(DomainLayer).Should().NotDependOnAny(PersistenceLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void DomainLayer_ShouldNotDependOn_PresentationLayer()
    {
        Types().That().Are(DomainLayer).Should().NotDependOnAny(PresentationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void ApplicationLayer_ShouldNotDependOn_InfrastructureLayer()
    {
        Types().That().Are(ApplicationLayer).Should().NotDependOnAny(InfrastructureLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void ApplicationLayer_ShouldNotDependOn_PersistenceLayer()
    {
        Types().That().Are(ApplicationLayer).Should().NotDependOnAny(PersistenceLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void ApplicationLayer_ShouldNotDependOn_PresentationLayer()
    {
        Types().That().Are(ApplicationLayer).Should().NotDependOnAny(PresentationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void InfrastructureLayer_ShouldNotDependOn_DomainLayer()
    {
        Types().That().Are(InfrastructureLayer).Should().NotDependOnAny(DomainLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void InfrastructureLayer_ShouldNotDependOn_PresentationLayer()
    {
        Types().That().Are(InfrastructureLayer).Should().NotDependOnAny(PresentationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void PersistenceLayer_ShouldNotDependOn_InfrastructureLayer()
    {
        Types().That().Are(PersistenceLayer).Should().NotDependOnAny(InfrastructureLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void PersistenceLayer_ShouldNotDependOn_PresentationLayer()
    {
        Types().That().Are(PersistenceLayer).Should().NotDependOnAny(PresentationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void CommonLayer_ShouldNotDependOn_ApplicationLayer()
    {
        Types().That().Are(CommonLayer).Should().NotDependOnAny(ApplicationLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void CommonLayer_ShouldNotDependOn_InfrastructureLayer()
    {
        Types().That().Are(CommonLayer).Should().NotDependOnAny(InfrastructureLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void CommonLayer_ShouldNotDependOn_PersistenceLayer()
    {
        Types().That().Are(CommonLayer).Should().NotDependOnAny(PersistenceLayer)
            .Check(Architecture);
    }

    [TestMethod]
    public void CommonLayer_ShouldNotDependOn_PresentationLayer()
    {
        Types().That().Are(CommonLayer).Should().NotDependOnAny(PresentationLayer)
            .Check(Architecture);
    }
}