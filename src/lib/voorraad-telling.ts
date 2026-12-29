import ExcelJS from "exceljs";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { fmtDatumTijd } from "@/lib/format";

export type TellingRegel = { partijcode: string; productafkomst: string; model: string; boxen: number; kazen: number; kg: number };

/** Actuele voorraad per partijcode (voor het scherm en de Excel-export). */
export async function voorraadPerPartijcode() {
  const boxen = await prisma.box.findMany({
    select: { partijcode: true, productafkomst: true, model: true, aantalKazen: true, nettoGram: true },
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
  const regels: TellingRegel[] = [...perPartij.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([partijcode, p]) => ({
      partijcode,
      productafkomst: [...p.afkomst].join(", "),
      model: [...p.model].join(", "),
      boxen: p.boxen,
      kazen: p.kazen,
      kg: p.gram / 1000,
    }));
  const totaal = {
    boxen: regels.reduce((t, r) => t + r.boxen, 0),
    kazen: regels.reduce((t, r) => t + r.kazen, 0),
    kg: regels.reduce((t, r) => t + r.kg, 0),
  };
  return { regels, totaal };
}

export const BEDRIJF = { naam: "Van Beek & De Vreugd Kaas", adres: "Planckstraat 12", plaats: "3902 HS Veenendaal" };
export const TELLING_TITEL = "Voorraad per partijcode";

/** Excel met dezelfde opbouw als het scherm en de PDF's: kop met logo, titel, peildatum, tabel, totaal. */
export async function maakVoorraadExcel() {
  const { regels, totaal } = await voorraadPerPartijcode();
  const nu = new Date();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cheese Stock Manager";
  const ws = wb.addWorksheet(TELLING_TITEL);
  [16, 26, 16, 14, 14, 14, 22].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  const GROEN = "FF213B2B";
  ws.getCell("A1").value = TELLING_TITEL;
  ws.getCell("A1").font = { bold: true, size: 14, color: { argb: GROEN } };
  ws.getCell("A2").value = "Peildatum:";
  ws.getCell("B2").value = fmtDatumTijd(nu);
  ws.getCell("A3").value = "Gegenereerd op:";
  ws.getCell("B3").value = fmtDatumTijd(nu);
  ws.getCell("E1").value = BEDRIJF.naam;
  ws.getCell("E1").font = { bold: true, color: { argb: GROEN } };
  ws.getCell("E2").value = BEDRIJF.adres;
  ws.getCell("E3").value = BEDRIJF.plaats;
  ws.getRow(1).height = 24;
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 18;

  try {
    const png = fs.readFileSync(path.join(process.cwd(), "public", "logo-emblem.png"));
    const breed = png.readUInt32BE(16);
    const hoog = png.readUInt32BE(20);
    const w = 52;
    const imageId = wb.addImage({ buffer: png as unknown as ExcelJS.Buffer, extension: "png" });
    ws.addImage(imageId, { tl: { col: 6.3, row: 0.1 }, ext: { width: w, height: Math.round((hoog / breed) * w) } });
  } catch {
    /* geen logo: dan zonder */
  }

  const kopRij = 5;
  const kop = ws.getRow(kopRij);
  ["Partijcode", "Productafkomst", "Model", "Aantal boxen", "Aantal kazen", "Totaal kg", "Geteld aantal kazen"].forEach((t, i) => {
    kop.getCell(i + 1).value = t;
  });
  kop.font = { bold: true };
  const rand = { style: "thin" as const, color: { argb: "FFD9D2BF" } };
  const kader = { top: rand, left: rand, bottom: rand, right: rand };
  kop.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD700" } };
    c.border = kader;
  });

  regels.forEach((r, i) => {
    const row = ws.getRow(kopRij + 1 + i);
    row.values = [r.partijcode, r.productafkomst, r.model, r.boxen, r.kazen, r.kg, null];
    for (let c = 1; c <= 7; c++) row.getCell(c).border = kader;
  });
  const eerste = kopRij + 1;
  const laatste = kopRij + regels.length;
  const totRij = ws.getRow(laatste + 1);
  totRij.getCell(1).value = "Totaal";
  if (regels.length) {
    totRij.getCell(4).value = { formula: `SUM(D${eerste}:D${laatste})`, result: totaal.boxen };
    totRij.getCell(5).value = { formula: `SUM(E${eerste}:E${laatste})`, result: totaal.kazen };
    totRij.getCell(6).value = { formula: `SUM(F${eerste}:F${laatste})`, result: totaal.kg };
  }
  totRij.font = { bold: true };
  for (let c = 1; c <= 7; c++) {
    totRij.getCell(c).border = kader;
    totRij.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFD700" } };
  }
  ws.getColumn(4).numFmt = "#,##0";
  ws.getColumn(5).numFmt = "#,##0";
  ws.getColumn(6).numFmt = "#,##0.0";
  ws.views = [{ state: "frozen", ySplit: kopRij }];
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const dag = nu.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  return { bytes, bestandsnaam: `Voorraad_per_partijcode_${dag}.xlsx`, regels, totaal, peil: fmtDatumTijd(nu) };
}
