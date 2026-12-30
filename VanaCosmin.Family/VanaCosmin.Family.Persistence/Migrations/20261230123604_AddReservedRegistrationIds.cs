using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddReservedRegistrationIds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ReservedRegistrationIds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmailHash = table.Column<byte[]>(type: "binary(32)", fixedLength: true, maxLength: 32, nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReservedRegistrationIds", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ReservedRegistrationIds_ExpiresAt",
                table: "ReservedRegistrationIds",
                column: "ExpiresAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ReservedRegistrationIds");
        }
    }
}
