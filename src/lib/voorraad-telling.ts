import { prisma } from "@/lib/prisma";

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
