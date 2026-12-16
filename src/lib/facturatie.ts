import { prisma } from "@/lib/prisma";
import { amsterdamDelen, amsterdamMiddernacht } from "@/lib/tijd";
import { berekenOpslag } from "@/lib/opslag";

/**
 * Periode: donderdag t/m woensdag, gegenereerd op donderdagochtend (§8/§8.1
 * van het ontwerpdocument). `generatieDatum` is de donderdag waarop het
 * rapport "gedraaid" wordt; de periode is de 7 dagen daarvoor.
 *
 * Alle dagen lopen van 00:00 tot 24:00 NEDERLANDSE tijd, ongeacht de
 * tijdzone van de server (Docker draait op UTC). `dagStarts` zijn de
 * beginmomenten van de 7 dagen in de periode.
 */
export function getPeriode(generatieDatum: Date) {
  const k = amsterdamDelen(generatieDatum);
  const dagStarts = Array.from({ length: 7 }, (_, i) => amsterdamMiddernacht(k.jaar, k.maand, k.dag - 7 + i));
  const start = dagStarts[0];
  // 23:59:59.999 op woensdag (de dag vóór generatieDatum)
  const eind = new Date(amsterdamMiddernacht(k.jaar, k.maand, k.dag).getTime() - 1);

  return { start, eind, generatieDatum, dagStarts };
}

/**
 * Meest recente donderdag op of vóór `nu` — dat is de "huidige" facturatieweek.
 * Geeft de donderdag terug als UTC-middernacht van die kalenderdatum (zoals
 * `?week=YYYY-MM-DD` in de adresbalk ook wordt ingelezen).
 */
export function huidigeGeneratieDatum(nu: Date = new Date()) {
  const k = amsterdamDelen(nu); // de kalenderdatum zoals die nu in Nederland is
  const dagenSindsDonderdag = (k.weekdag - 4 + 7) % 7;
  return new Date(Date.UTC(k.jaar, k.maand - 1, k.dag - dagenSindsDonderdag));
}

export function weekLabel(periode: { start: Date; eind: Date }) {
  // Het weeknummer volgt de ISO-week van de EINDDATUM (woensdag), net als in
  // het oude rapport: periode 01-10 t/m 07-10-2026 heet "W41" (de donderdag
  // erbij zou nog in week 40 vallen).
  const iso = getIsoWeekNumber(periode.eind);
  const fmt = (d: Date) => d.toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", timeZone: "Europe/Amsterdam" });
  const fmtVol = (d: Date) =>
    d.toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Amsterdam" });
  return {
    week: `Week ${iso.week} · ${iso.year}`,
    range: `${fmt(periode.start)} t/m ${fmt(periode.eind)}`,
    // Opmaak zoals in het oude rapport (voor de PDF)
    pdfWeek: `W${String(iso.week).padStart(2, "0")}-${iso.year}`,
    pdfRange: `${fmtVol(periode.start)} t/m ${fmtVol(periode.eind)}`,
    bestandsnaam: `Facturatie_overzicht_Week_${iso.week}.pdf`,
  };
}

function getIsoWeekNumber(date: Date) {
  const k = amsterdamDelen(date);
  const d = new Date(Date.UTC(k.jaar, k.maand - 1, k.dag));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / (24 * 60 * 60 * 1000) + 1) / 7);
  return { week, year: d.getUTCFullYear() };
}

const VANAF_ALTIJD = new Date(0);

type CorrectieRij = { id: string; boxId: number; deltaGram: number; terugwerkend: boolean; reden: string | null; tijd: Date };

async function leesCorrecties(boxIds?: number[]): Promise<CorrectieRij[]> {
  return prisma.boxCorrectie.findMany({
    where: boxIds ? { boxId: { in: boxIds } } : undefined,
    orderBy: { tijd: "asc" },
    select: { id: true, boxId: true, deltaGram: true, terugwerkend: true, reden: true, tijd: true },
  });
}

/**
 * Inslagregels van de periode. Een terugwerkende gewichtscorrectie past het
 * gewicht van de inslagregel zelf aan. Een correctie "vanaf nu" komt als eigen
 * regel (verschil, mag negatief zijn) in de week waarin ze is gedaan.
 */
export async function getInslagRegels(start: Date, eind: Date) {
  const regels = await prisma.inslagLog.findMany({
    where: { inslagtijd: { gte: start, lte: eind } },
    orderBy: { inslagtijd: "asc" },
  });
  const correcties = await leesCorrecties();
  if (correcties.length === 0) return regels;

  const aangepast = regels.map((r) => {
    const delta = correcties.filter((c) => c.terugwerkend && c.boxId === r.boxId).reduce((som, c) => som + c.deltaGram, 0);
    return delta ? { ...r, nettoGram: r.nettoGram + delta } : r;
  });

  const extra: typeof regels = [];
  for (const c of correcties) {
    if (c.terugwerkend || c.tijd < start || c.tijd > eind) continue;
    const basis = await prisma.inslagLog.findFirst({ where: { boxId: c.boxId }, orderBy: { inslagtijd: "asc" } });
    if (!basis) continue;
    extra.push({
      ...basis,
      id: `correctie-${c.id}`,
      transactionId: `correctie-${c.id}`,
      aantalKazen: 0,
      nettoGram: c.deltaGram,
      inslagtijd: c.tijd,
      opmerking: `Correctie gewicht${c.reden ? `: ${c.reden}` : ""}`,
    });
  }
  return [...aangepast, ...extra].sort((a, b) => a.inslagtijd.getTime() - b.inslagtijd.getTime());
}

export async function getUitslagRegels(start: Date, eind: Date, tarief: "standaard" | "geetiketteerd") {
  return prisma.uitslagLog.findMany({
    where: { uitslagtijd: { gte: start, lte: eind }, tarief },
    orderBy: { uitslagtijd: "asc" },
  });
}

/**
 * Reconstrueert de opslag (kg-dagen) per partijcode/productafkomst/model over
 * de periode, uit InslagLog + UitslagLog. De rekenregel zelf staat in
 * `lib/opslag.ts`: een box telt mee op een dag als hij bij het BEGIN van die
 * dag (00:00) in opslag lag — gelijk aan de dagelijkse StartDag-snapshot van
 * het oude Excel-systeem.
 */
export async function getOpslagRegels(dagStarts: Date[], eind: Date) {
  const inslagLogs = await prisma.inslagLog.findMany({
    where: { inslagtijd: { lte: eind } },
    select: { boxId: true, partijcode: true, productafkomst: true, model: true, nettoGram: true, inslagtijd: true },
  });
  const boxIds = inslagLogs.map((l) => l.boxId);
  const uitslagLogs = boxIds.length
    ? await prisma.uitslagLog.findMany({
        where: { boxId: { in: boxIds }, uitslagtijd: { lte: eind } },
        select: { boxId: true, nettoGramUit: true, uitslagtijd: true },
      })
    : [];

  const correcties = await leesCorrecties(boxIds);
  const metCorrecties = inslagLogs.map((l) => ({
    ...l,
    correcties: correcties
      .filter((c) => c.boxId === l.boxId)
      .map((c) => ({ tijd: c.terugwerkend ? VANAF_ALTIJD : c.tijd, deltaGram: c.deltaGram })),
  }));

  return berekenOpslag(metCorrecties, uitslagLogs, dagStarts).map((r) => ({
    partijcode: r.partijcode,
    productafkomst: r.productafkomst,
    model: r.model,
    kgDagen: r.kgDagen,
    aantalDagen: r.aantalDagen,
  }));
}

export async function getFacturatieOverzicht(generatieDatum: Date) {
  const periode = getPeriode(generatieDatum);
  const [inslag, uitslagStandaard, uitslagGeetiketteerd, opslag] = await Promise.all([
    getInslagRegels(periode.start, periode.eind),
    getUitslagRegels(periode.start, periode.eind, "standaard"),
    getUitslagRegels(periode.start, periode.eind, "geetiketteerd"),
    getOpslagRegels(periode.dagStarts, periode.eind),
  ]);

  const sumGram = (arr: { nettoGram: number }[]) => arr.reduce((s, x) => s + x.nettoGram, 0);
  const sumGramUit = (arr: { nettoGramUit: number }[]) => arr.reduce((s, x) => s + x.nettoGramUit, 0);

  return {
    periode,
    inslag,
    uitslagStandaard,
    uitslagGeetiketteerd,
    opslag,
    totalen: {
      inslagKg: sumGram(inslag) / 1000,
      opslagKgDagen: opslag.reduce((s, x) => s + x.kgDagen, 0),
      uitslagStandaardKg: sumGramUit(uitslagStandaard) / 1000,
      uitslagGeetiketteerdKg: sumGramUit(uitslagGeetiketteerd) / 1000,
    },
  };
}
