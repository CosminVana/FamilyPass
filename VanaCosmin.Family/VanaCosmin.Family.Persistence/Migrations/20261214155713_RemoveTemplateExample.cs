using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VanaCosmin.Family.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RemoveTemplateExample : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CleanTemplateEntityEntityGroup");

            migrationBuilder.DropTable(
                name: "CleanTemplateEntityNotes");

            migrationBuilder.DropTable(
                name: "EntityGroups");

            migrationBuilder.DropTable(
                name: "CleanTemplateEntities");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CleanTemplateEntities",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Score = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    ValidFrom = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ValidUntil = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanTemplateEntities", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "EntityGroups",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EntityGroups", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "CleanTemplateEntityNotes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CleanTemplateEntityId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(1024)", maxLength: 1024, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanTemplateEntityNotes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CleanTemplateEntityNotes_CleanTemplateEntities_CleanTemplateEntityId",
                        column: x => x.CleanTemplateEntityId,
                        principalTable: "CleanTemplateEntities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "CleanTemplateEntityEntityGroup",
                columns: table => new
                {
                    CleanTemplateEntityId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EntityGroupId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CleanTemplateEntityEntityGroup", x => new { x.CleanTemplateEntityId, x.EntityGroupId });
                    table.ForeignKey(
                        name: "FK_CleanTemplateEntityEntityGroup_CleanTemplateEntities_CleanTemplateEntityId",
                        column: x => x.CleanTemplateEntityId,
                        principalTable: "CleanTemplateEntities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_CleanTemplateEntityEntityGroup_EntityGroups_EntityGroupId",
                        column: x => x.EntityGroupId,
                        principalTable: "EntityGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CleanTemplateEntityEntityGroup_EntityGroupId",
                table: "CleanTemplateEntityEntityGroup",
                column: "EntityGroupId");

            migrationBuilder.CreateIndex(
                name: "IX_CleanTemplateEntityNotes_CleanTemplateEntityId",
                table: "CleanTemplateEntityNotes",
                column: "CleanTemplateEntityId");
        }
    }
}
