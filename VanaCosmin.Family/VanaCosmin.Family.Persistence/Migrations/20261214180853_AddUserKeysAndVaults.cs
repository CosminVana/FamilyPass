using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddUserKeysAndVaults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "UserKeys",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KdfAlgorithm = table.Column<byte>(type: "tinyint", nullable: false),
                    KdfSalt = table.Column<byte[]>(type: "varbinary(16)", maxLength: 16, nullable: false),
                    KdfMemoryKiB = table.Column<int>(type: "int", nullable: false),
                    KdfIterations = table.Column<int>(type: "int", nullable: false),
                    EncryptedAccountKey = table.Column<byte[]>(type: "varbinary(73)", maxLength: 73, nullable: false),
                    AccountKeyAuthHash = table.Column<byte[]>(type: "binary(32)", fixedLength: true, maxLength: 32, nullable: false),
                    AccountKeyVersion = table.Column<int>(type: "int", nullable: false),
                    MasterPasswordVersion = table.Column<int>(type: "int", nullable: false),
                    PublicEncryptionKey = table.Column<byte[]>(type: "varbinary(32)", maxLength: 32, nullable: false),
                    PublicSigningKey = table.Column<byte[]>(type: "varbinary(32)", maxLength: 32, nullable: false),
                    PublicKeySignature = table.Column<byte[]>(type: "varbinary(64)", maxLength: 64, nullable: false),
                    EncryptedPrivateEncryptionKey = table.Column<byte[]>(type: "varbinary(73)", maxLength: 73, nullable: false),
                    EncryptedPrivateSigningKey = table.Column<byte[]>(type: "varbinary(73)", maxLength: 73, nullable: false),
                    EncryptedContacts = table.Column<byte[]>(type: "varbinary(max)", nullable: true),
                    UpdatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserKeys", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_UserKeys_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Vaults",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Type = table.Column<byte>(type: "tinyint", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OwnerFamilyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EncryptedMetadata = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    EncryptedRoster = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    RosterVersion = table.Column<int>(type: "int", nullable: false),
                    CurrentKeyVersion = table.Column<int>(type: "int", nullable: false),
                    RotationPending = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Vaults", x => x.Id);
                    table.CheckConstraint("CK_Vaults_ExactlyOneOwner", "([Type] IN (1, 2) AND [OwnerUserId] IS NOT NULL AND [OwnerFamilyId] IS NULL) OR ([Type] = 3 AND [OwnerFamilyId] IS NOT NULL AND [OwnerUserId] IS NULL)");
                    table.ForeignKey(
                        name: "FK_Vaults_AspNetUsers_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "VaultMembers",
                columns: table => new
                {
                    VaultId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Permission = table.Column<byte>(type: "tinyint", nullable: false),
                    Status = table.Column<byte>(type: "tinyint", nullable: false),
                    InvitedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    KeyVersion = table.Column<int>(type: "int", nullable: false),
                    WrapType = table.Column<byte>(type: "tinyint", nullable: false),
                    EncryptedVaultKey = table.Column<byte[]>(type: "varbinary(100)", maxLength: 100, nullable: true),
                    GrantedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GrantSignature = table.Column<byte[]>(type: "varbinary(64)", maxLength: 64, nullable: true),
                    ExpiresAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_VaultMembers", x => new { x.VaultId, x.UserId });
                    table.ForeignKey(
                        name: "FK_VaultMembers_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_VaultMembers_Vaults_VaultId",
                        column: x => x.VaultId,
                        principalTable: "Vaults",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_VaultMembers_UserId",
                table: "VaultMembers",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Vaults_OwnerFamilyId",
                table: "Vaults",
                column: "OwnerFamilyId");

            migrationBuilder.CreateIndex(
                name: "IX_Vaults_OwnerUserId_Personal",
                table: "Vaults",
                column: "OwnerUserId",
                unique: true,
                filter: "[Type] = 1");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UserKeys");

            migrationBuilder.DropTable(
                name: "VaultMembers");

            migrationBuilder.DropTable(
                name: "Vaults");
        }
    }
}
