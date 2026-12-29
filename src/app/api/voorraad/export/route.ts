import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActiviteit } from "@/lib/audit";
import { fmtDatumTijd } from "@/lib/format";

// Excel met de actuele voorraad per partijcode (voor de voorraadtelling).
export async function GET() {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canVoorraad) return NextResponse.json({ error: "Geen rechten voor voorraad" }, { status: 403 });

  const boxen = await prisma.box.findMany({
    select: { boxId: true, partijcode: true, productafkomst: true, model: true, aantalKazen: true, nettoGram: true },
  });

  const perPartij = new Map<string, { afkomst: Set<string>; model: Set<string>; boxen: number; kazen: number; gram: number }>();
  for (const b of boxen) {
    let p = perPartij.get(b.partijcode);
    if (!p) {
      p = { afkomst: new Set(), model: new Set(), boxen: 0, kazen: 0, gram: 0 };
      perPartij.set(b.partijcode, p);
    }
    p.afkomst.add(b.productafkomst);
    p.model.add(b.model);
    p.boxen += 1;
    p.kazen += b.aantalKazen;
    p.gram += b.nettoGram;
  }
  const regels = [...perPartij.entries()].sort((a, b) => a[0].localeCompare(b[0]));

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
  for (const [partij, p] of regels) {
    ws.addRow({
      partij,
      afkomst: [...p.afkomst].join(", "),
      model: [...p.model].join(", "),
      boxen: p.boxen,
      kazen: p.kazen,
      kg: p.gram / 1000,
      geteld: null,
    });
  }
  const eerste = 2;
  const laatste = regels.length + 1;
  const totaal = ws.addRow({
    partij: "Totaal",
    boxen: regels.length ? { formula: `SUM(D${eerste}:D${laatste})`, result: boxen.length } : 0,
    kazen: regels.length ? { formula: `SUM(E${eerste}:E${laatste})`, result: boxen.reduce((t, b) => t + b.aantalKazen, 0) } : 0,
    kg: regels.length ? { formula: `SUM(F${eerste}:F${laatste})`, result: boxen.reduce((t, b) => t + b.nettoGram, 0) / 1000 } : 0,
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
  await logActiviteit(gebruiker, "Export", `Voorraad per partijcode geëxporteerd naar Excel (${regels.length} partijcodes, ${boxen.length} boxen)`);

  const dag = nu.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Voorraad_per_partijcode_${dag}.xlsx"`,
    },
  });
}
