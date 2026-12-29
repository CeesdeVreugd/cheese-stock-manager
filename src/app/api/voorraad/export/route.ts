import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { voorraadPerPartijcode } from "@/lib/voorraad-telling";
import { logActiviteit } from "@/lib/audit";
import { fmtDatumTijd } from "@/lib/format";

// Excel met de actuele voorraad per partijcode (voor de voorraadtelling).
export async function GET() {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canVoorraad) return NextResponse.json({ error: "Geen rechten voor voorraad" }, { status: 403 });

  const { regels, totaal: som } = await voorraadPerPartijcode();

  const nu = new Date();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cheese Stock Manager";
  const ws = wb.addWorksheet("Voorraad per partijcode");
  ws.columns = [
    { header: "Partijcode", key: "partij", width: 16 },
    { header: "Productafkomst", key: "afkomst", width: 24 },
    { header: "Model", key: "model", width: 16 },
    { header: "Aantal boxen", key: "boxen", width: 14 },
    { header: "Aantal kazen", key: "kazen", width: 14 },
    { header: "Totaal kg", key: "kg", width: 14 },
    { header: "Geteld aantal kazen", key: "geteld", width: 20 },
  ];
  for (const r of regels) {
    ws.addRow({ partij: r.partijcode, afkomst: r.productafkomst, model: r.model, boxen: r.boxen, kazen: r.kazen, kg: r.kg, geteld: null });
  }
  const eerste = 2;
  const laatste = regels.length + 1;
  const totaal = ws.addRow({
    partij: "Totaal",
    boxen: regels.length ? { formula: `SUM(D${eerste}:D${laatste})`, result: som.boxen } : 0,
    kazen: regels.length ? { formula: `SUM(E${eerste}:E${laatste})`, result: som.kazen } : 0,
    kg: regels.length ? { formula: `SUM(F${eerste}:F${laatste})`, result: som.kg } : 0,
  });
  ws.getColumn("kg").numFmt = "#,##0.0";
  ws.getColumn("boxen").numFmt = "#,##0";
  ws.getColumn("kazen").numFmt = "#,##0";
  const kop = ws.getRow(1);
  kop.font = { bold: true };
  kop.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD700" } };
  });
  totaal.font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.addRow([]);
  ws.addRow([`Peildatum: ${fmtDatumTijd(nu)} (actuele voorraad)`]);

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  await logActiviteit(gebruiker, "Export", `Voorraad per partijcode geëxporteerd naar Excel (${regels.length} partijcodes, ${som.boxen} boxen)`);

  const dag = nu.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Voorraad_per_partijcode_${dag}.xlsx"`,
    },
  });
}
