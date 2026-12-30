using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAuditLogVaults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "DestinationVaultId",
                table: "AuditLogs",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "VaultId",
                table: "AuditLogs",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_DestinationVaultId_Timestamp",
                table: "AuditLogs",
                columns: new[] { "DestinationVaultId", "Timestamp" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditLogs_VaultId_Timestamp",
                table: "AuditLogs",
                columns: new[] { "VaultId", "Timestamp" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_DestinationVaultId_Timestamp",
                table: "AuditLogs");

            migrationBuilder.DropIndex(
                name: "IX_AuditLogs_VaultId_Timestamp",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "DestinationVaultId",
                table: "AuditLogs");

            migrationBuilder.DropColumn(
                name: "VaultId",
                table: "AuditLogs");
        }
    }
}
