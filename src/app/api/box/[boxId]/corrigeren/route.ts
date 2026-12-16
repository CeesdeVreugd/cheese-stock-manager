import { NextRequest, NextResponse } from "next/server";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActiviteit } from "@/lib/audit";
import { getal, optioneleTekst } from "@/lib/valideer";

class GebruikersFout extends Error {}

// Past het gewicht van een box aan die verkeerd is ingeslagen. Alleen voor
// boxen waar nog niets van is uitgeslagen. Alleen beheerders: het raakt de
// facturatie.
export async function POST(req: NextRequest, { params }: { params: Promise<{ boxId: string }> }) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canBeheer) return NextResponse.json({ error: "Alleen een beheerder kan een gewicht corrigeren" }, { status: 403 });

  const { boxId: raw } = await params;
  const boxId = Number(raw);
  if (!/^[0-9]{1,9}$/.test(raw) || !Number.isInteger(boxId) || boxId <= 0) return NextResponse.json({ error: "Ongeldig BoxID" }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const nieuwKg = getal(body.nettoKg, 0.001, 100000);
  const reden = optioneleTekst(body.reden, 300);
  if (nieuwKg === null) return NextResponse.json({ error: "Nieuw gewicht is ongeldig" }, { status: 400 });
  if (reden === undefined) return NextResponse.json({ error: "Reden is te lang" }, { status: 400 });
  if (typeof body.terugwerkend !== "boolean") return NextResponse.json({ error: "Kies of de correctie terugwerkend is" }, { status: 400 });
  const terugwerkend = body.terugwerkend;
  const nieuwGram = Math.round(nieuwKg * 1000);

  try {
    const uitkomst = await prisma.$transaction(async (tx) => {
      const box = await tx.box.findUnique({ where: { boxId } });
      if (!box) throw new GebruikersFout("Deze box zit niet (meer) in de voorraad");
      const uitslagen = await tx.uitslagLog.count({ where: { boxId } });
      if (uitslagen > 0) throw new GebruikersFout("Van deze box is al iets uitgeslagen; corrigeren kan alleen bij een box die nog helemaal compleet is");
      if (nieuwGram === box.nettoGram) throw new GebruikersFout("Het nieuwe gewicht is gelijk aan het huidige gewicht");

      // Alleen aanpassen als de box nog precies zo is als hierboven gelezen.
      const gewijzigd = await tx.box.updateMany({
        where: { id: box.id, nettoGram: box.nettoGram, aantalKazen: box.aantalKazen },
        data: { nettoGram: nieuwGram, laatsteMutatie: new Date() },
      });
      if (gewijzigd.count !== 1) throw new GebruikersFout("De box is net door iemand anders gewijzigd. Ververs het scherm en probeer opnieuw.");

      await tx.boxCorrectie.create({
        data: {
          boxId,
          nettoGramVoor: box.nettoGram,
          nettoGramNa: nieuwGram,
          deltaGram: nieuwGram - box.nettoGram,
          terugwerkend,
          reden,
          gebruikerId: gebruiker.id,
        },
      });
      return { voor: box.nettoGram, na: nieuwGram };
    });

    const kg = (g: number) => (g / 1000).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 3 });
    await logActiviteit(
      gebruiker,
      "Correctie",
      `Box #${boxId}: gewicht ${kg(uitkomst.voor)} kg → ${kg(uitkomst.na)} kg (${terugwerkend ? "terugwerkend vanaf inslag" : "vanaf nu"})${reden ? ` — ${reden}` : ""}`
    );
    return NextResponse.json({ ok: true, ...uitkomst });
  } catch (err) {
    if (err instanceof GebruikersFout) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error(err);
    return NextResponse.json({ error: "Corrigeren mislukt, probeer opnieuw" }, { status: 500 });
  }
}
