using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Users.Commands.DeleteUser;
using VanaCosmin.Family.Application.Users.Dto;

namespace VanaCosmin.Family.UnitTests.Users.Commands.DeleteUser;

[TestClass]
public sealed class DeleteUserCommandValidatorTests
{
    private static readonly Guid Family = Guid.NewGuid();

    private static bool IsValid(Guid userId, params NewFamilyOwnerDto[] owners) =>
        new DeleteUserCommandValidator().Validate(new DeleteUserCommand
        {
            UserId = userId,
            Deletion = new UserDeletionDto { NewFamilyOwners = owners },
        }).IsValid;

    [TestMethod]
    public void It_needs_a_step_up_and_the_administrators_master_password()
    {
        Assert.IsTrue(typeof(DeleteUserCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsFalse(typeof(DeleteUserCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
    }

    [TestMethod]
    public void A_user_with_or_without_new_owners_is_accepted()
    {
        Assert.IsTrue(IsValid(Guid.NewGuid()));
        Assert.IsTrue(IsValid(Guid.NewGuid(), new(Family, Guid.NewGuid()), new(Guid.NewGuid(), Guid.NewGuid())));
    }

    [TestMethod]
    public void Missing_ids_and_two_owners_for_one_family_are_refused()
    {
        Assert.IsFalse(IsValid(Guid.Empty));
        Assert.IsFalse(IsValid(Guid.NewGuid(), new NewFamilyOwnerDto(Guid.Empty, Guid.NewGuid())));
        Assert.IsFalse(IsValid(Guid.NewGuid(), new NewFamilyOwnerDto(Family, Guid.Empty)));
        Assert.IsFalse(IsValid(Guid.NewGuid(), new(Family, Guid.NewGuid()), new(Family, Guid.NewGuid())));
        Assert.IsFalse(IsValid(Guid.NewGuid(), null!, null!));
        Assert.IsFalse(new DeleteUserCommandValidator().Validate(new DeleteUserCommand
        {
            UserId = Guid.NewGuid(),
            Deletion = new UserDeletionDto { NewFamilyOwners = null! },
        }).IsValid);
    }
}