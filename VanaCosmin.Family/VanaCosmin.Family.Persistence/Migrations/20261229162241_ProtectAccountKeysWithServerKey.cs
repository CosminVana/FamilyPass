using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProtectAccountKeysWithServerKey : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<byte[]>(
                name: "EncryptedAccountKey",
                table: "UserKeys",
                type: "varbinary(102)",
                maxLength: 102,
                nullable: false,
                oldClrType: typeof(byte[]),
                oldType: "varbinary(73)",
                oldMaxLength: 73);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<byte[]>(
                name: "EncryptedAccountKey",
                table: "UserKeys",
                type: "varbinary(73)",
                maxLength: 73,
                nullable: false,
                oldClrType: typeof(byte[]),
                oldType: "varbinary(102)",
                oldMaxLength: 102);
        }
    }
}
