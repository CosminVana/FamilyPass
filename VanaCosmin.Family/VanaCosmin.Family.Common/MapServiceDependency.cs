namespace VanaCosmin.Family.Common;

[AttributeUsage(AttributeTargets.Class)]
public class MapServiceDependency(string Name) : Attribute
{
    public string Name = Name;
}