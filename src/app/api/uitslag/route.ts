import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { tekst, optioneleTekst, geheelGetal } from "@/lib/valideer";

// Meldingen die de gebruiker mag zien; andere (interne) fouten blijven in de logboeken.
class GebruikersFout extends Error {}

export async function POST(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canUitslag) return NextResponse.json({ error: "Geen rechten voor uitslag" }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const transactionId = tekst(body.transactionId, 100);
  const boxIdGetal = geheelGetal(body.boxId, 1, 2_000_000_000);
  const { uitslagType, tarief } = body as { uitslagType?: string; tarief?: string };
  const opmerking = optioneleTekst(body.opmerking, 500);
  const afroepId = body.afroepId === undefined || body.afroepId === null || body.afroepId === "" ? null : tekst(body.afroepId, 100);

  if (!transactionId || boxIdGetal === null) {
    return NextResponse.json({ error: "Ontbrekende gegevens" }, { status: 400 });
  }
  if (!["volledig", "klein"].includes(uitslagType ?? "")) {
    return NextResponse.json({ error: "Ongeldig uitslag type" }, { status: 400 });
  }
  if (!["standaard", "geetiketteerd"].includes(tarief ?? "")) {
    return NextResponse.json({ error: "Ongeldig uitslag tarief" }, { status: 400 });
  }
  if (opmerking === undefined) return NextResponse.json({ error: "Opmerking is te lang" }, { status: 400 });
  if (body.afroepId && !afroepId) return NextResponse.json({ error: "Ongeldige afroep" }, { status: 400 });
  const aantalKazenUit = uitslagType === "volledig" ? 0 : geheelGetal(body.aantalKazenUit, 1, 100000);
  if (aantalKazenUit === null) return NextResponse.json({ error: "Aantal kazen uit is ongeldig" }, { status: 400 });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const bestaand = await tx.uitslagLog.findUnique({ where: { transactionId } });
      if (bestaand) return { herhaling: true as const };

      const box = await tx.box.findUnique({ where: { boxId: boxIdGetal } });
      if (!box) throw new GebruikersFout("Box niet gevonden");

      const isVolledig = uitslagType === "volledig";
      const aantalUit = isVolledig ? box.aantalKazen : aantalKazenUit;
      if (aantalUit <= 0 || aantalUit > box.aantalKazen) {
        throw new GebruikersFout("Aantal kazen uit klopt niet met de beschikbare hoeveelheid");
      }
      const gramPerKaas = box.nettoGram / box.aantalKazen;
      const gramUit = Math.round(gramPerKaas * aantalUit);

      await tx.uitslagLog.create({
        data: {
          transactionId,
          boxId: box.boxId,
          productafkomst: box.productafkomst,
          proces: box.proces,
          model: box.model,
          partijcode: box.partijcode,
          productiedatum: box.productiedatum,
          uitslagType: uitslagType as "volledig" | "klein",
          tarief: tarief as "standaard" | "geetiketteerd",
          aantalKazenUit: aantalUit,
          nettoGramUit: gramUit,
          opmerking,
          gebruikerId: gebruiker.id,
          afroepId,
        },
      });

      // Alleen aanpassen als de box nog precies zo is als hierboven gelezen:
      // wint een andere uitslag tegelijk, dan lukt deze niet (en gaat dus niets dubbel).
      const nogHetzelfde = { id: box.id, aantalKazen: box.aantalKazen, nettoGram: box.nettoGram };
      const aangepast =
        isVolledig || aantalUit === box.aantalKazen
          ? await tx.box.deleteMany({ where: nogHetzelfde })
          : await tx.box.updateMany({
              where: nogHetzelfde,
              data: { aantalKazen: box.aantalKazen - aantalUit, nettoGram: box.nettoGram - gramUit, laatsteMutatie: new Date() },
            });
      if (aangepast.count !== 1) {
        throw new GebruikersFout("Deze box is net door iemand anders gewijzigd. Ververs het scherm en probeer opnieuw.");
      }

      // Als deze uitslag een afroeporder afrondt: die meteen op "uitgevoerd"
      // zetten, met wie en wanneer — scheelt een losse handeling in
      // Afroeporders.
      if (afroepId) {
        await tx.afroep.update({
          where: { id: afroepId },
          data: { status: "uitgevoerd", afgehandeldDoorId: gebruiker.id, afgehandeldOp: new Date() },
        });
      }

      return { herhaling: false as const, boxId: box.boxId, aantalUit };
    });

    if (!result.herhaling) {
      await logActiviteit(
        gebruiker,
        "Uitslag",
        `Box #${result.boxId} — ${uitslagType} (${result.aantalUit} kazen, ${tarief})${afroepId ? " · via afroep" : ""}`
      );
    }

    return NextResponse.json({ ok: true, herhaling: result.herhaling });
  } catch (err: any) {
    console.error(err);
    const melding = err instanceof GebruikersFout ? err.message : "Uitslag verwerken mislukt, probeer opnieuw";
    return NextResponse.json({ error: melding }, { status: 400 });
  }
}
