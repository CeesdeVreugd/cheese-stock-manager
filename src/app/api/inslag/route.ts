import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { tekst, optioneleTekst, geheelGetal, getal, datum } from "@/lib/valideer";

export async function POST(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canInslag) return NextResponse.json({ error: "Geen rechten voor inslag" }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }

  // Alles wat uit de browser komt wordt hier opnieuw gecontroleerd.
  const transactionId = tekst(body.transactionId, 100);
  const productafkomst = tekst(body.productafkomst, 100);
  const proces = tekst(body.proces, 100);
  const model = tekst(body.model, 100);
  const partijcode = typeof body.partijcode === "string" ? body.partijcode : "";
  const productiedatumD = datum(body.productiedatum);
  const aantalKazen = geheelGetal(body.aantalKazen, 1, 100000);
  const nettoKg = getal(body.nettoGram, 0.001, 100000);
  const opmerking = optioneleTekst(body.opmerking, 500);

  if (!transactionId) return NextResponse.json({ error: "transactionId ontbreekt" }, { status: 400 });
  if (!productafkomst || !proces || !model) return NextResponse.json({ error: "Productafkomst, proces en model zijn verplicht" }, { status: 400 });
  if (!/^[0-9]{10}$/.test(partijcode)) return NextResponse.json({ error: "Partijcode moet 10 cijfers zijn" }, { status: 400 });
  if (!productiedatumD) return NextResponse.json({ error: "Productiedatum is ongeldig" }, { status: 400 });
  if (aantalKazen === null) return NextResponse.json({ error: "Aantal kazen is ongeldig" }, { status: 400 });
  if (nettoKg === null) return NextResponse.json({ error: "Netto gewicht is ongeldig" }, { status: 400 });
  if (opmerking === undefined) return NextResponse.json({ error: "Opmerking is te lang" }, { status: 400 });

  // Productafkomst, proces en model moeten uit de validatielijsten komen.
  const lijsten = await prisma.validatieItem.findMany({
    where: {
      actief: true,
      OR: [
        { soort: "productafkomst", naam: productafkomst },
        { soort: "proces", naam: proces },
        { soort: "model", naam: model },
      ],
    },
    select: { soort: true },
  });
  const gevonden = new Set(lijsten.map((l) => l.soort));
  if (!gevonden.has("productafkomst") || !gevonden.has("proces") || !gevonden.has("model")) {
    return NextResponse.json({ error: "Kies productafkomst, proces en model uit de lijsten" }, { status: 400 });
  }

  try {
    // Eén databasetransactie: box aanmaken + log wegschrijven slagen samen of falen samen (§9)
    const result = await prisma.$transaction(async (tx) => {
      // Idempotency: als deze transactionId al bestaat, is dit een herhaalde
      // poging (bv. na een timeout) — geef gewoon de eerder aangemaakte box terug.
      const bestaand = await tx.inslagLog.findUnique({ where: { transactionId } });
      if (bestaand) {
        const box = await tx.box.findUnique({ where: { boxId: bestaand.boxId } });
        return { box, herhaling: true };
      }

      const box = await tx.box.create({
        data: {
          productafkomst,
          proces,
          model,
          partijcode,
          productiedatum: productiedatumD,
          aantalKazen,
          nettoGram: Math.round(nettoKg * 1000),
          opmerking,
        },
      });

      await tx.inslagLog.create({
        data: {
          transactionId,
          boxId: box.boxId,
          productafkomst,
          proces,
          model,
          partijcode,
          productiedatum: productiedatumD,
          aantalKazen,
          nettoGram: box.nettoGram,
          opmerking,
          gebruikerId: gebruiker.id,
        },
      });

      return { box, herhaling: false };
    });

    if (!result.herhaling) {
      await logActiviteit(
        gebruiker,
        "Inslag",
        `Box #${result.box?.boxId} — ${productafkomst}, ${model}, ${aantalKazen} kazen`
      );
    }

    return NextResponse.json({ ok: true, box: result.box, herhaling: result.herhaling });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Opslaan mislukt, probeer opnieuw" }, { status: 500 });
  }
}
