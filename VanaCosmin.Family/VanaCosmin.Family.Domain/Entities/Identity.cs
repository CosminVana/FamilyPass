namespace VanaCosmin.Family.Domain.Entities;

public class ApplicationUser : IdentityUser<Guid>
{
    public ApplicationUser()
    {
        UserRoles = [];
    }

    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? DisplayName { get; set; }

    public DateTime? CreatedAt { get; set; }

    public string? PendingEmail { get; set; }
    public DateTime? PendingEmailRequestedAt { get; set; }

    public ICollection<UserRole> UserRoles { get; set; }
}

public class Role : IdentityRole<Guid>
{
    public Role()
    {
        UserRoles = [];
    }

    public virtual ICollection<UserRole> UserRoles { get; set; }
}

public class UserRole : IdentityUserRole<Guid>
{
    public virtual ApplicationUser User { get; set; } = null!;
    public virtual Role Role { get; set; } = null!;
}