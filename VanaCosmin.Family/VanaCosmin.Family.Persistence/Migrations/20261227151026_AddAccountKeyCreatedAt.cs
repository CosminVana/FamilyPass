using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAccountKeyCreatedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "AccountKeyCreatedAt",
                table: "UserKeys",
                type: "datetime2",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            // Existing accounts: the keys are as old as the account, or at least as the last change of the row.
            migrationBuilder.Sql(
                "UPDATE k SET AccountKeyCreatedAt = COALESCE(u.CreatedAt, k.UpdatedAt) " +
                "FROM UserKeys k JOIN AspNetUsers u ON u.Id = k.UserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AccountKeyCreatedAt",
                table: "UserKeys");
        }
    }
}
