using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Istanta.Migrations.Contesto2
{
    /// <summary>
    /// TASK-0d7deb14: menabo_ref la scriveva solo il menabo' web, tolto con la PR #474. Le righe rimaste
    /// non devono impedire di eliminare un record del tracciato: la chiave esterna verso
    /// promo_tracciati_records diventa ON DELETE SET NULL, la riga resta con id_record vuoto.
    /// La tabella e i suoi dati restano.
    /// </summary>
    public partial class MenaboRefSenzaBlocco : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_menabo_promo_tracciati_records",
                table: "menabo_ref");

            migrationBuilder.AddForeignKey(
                name: "FK_menabo_promo_tracciati_records",
                table: "menabo_ref",
                column: "id_record",
                principalTable: "promo_tracciati_records",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_menabo_promo_tracciati_records",
                table: "menabo_ref");

            migrationBuilder.AddForeignKey(
                name: "FK_menabo_promo_tracciati_records",
                table: "menabo_ref",
                column: "id_record",
                principalTable: "promo_tracciati_records",
                principalColumn: "id");
        }
    }
}
