import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { stuurPushNaarRecht } from "@/lib/push";
import { beschikbaarVoorBox } from "@/lib/afroep";
import { tekst, optioneleTekst, geheelGetal } from "@/lib/valideer";

export async function GET(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canReserveren) return NextResponse.json({ error: "Geen rechten voor afroep" }, { status: 403 });

  const statusParam = req.nextUrl.searchParams.get("status");
  const afroeporders = await prisma.afroep.findMany({
    where: statusParam && ["open", "uitgevoerd", "geannuleerd"].includes(statusParam) ? { status: statusParam as "open" | "uitgevoerd" | "geannuleerd" } : undefined,
    include: { gebruiker: { select: { naam: true } }, afgehandeldDoor: { select: { naam: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({ afroeporders });
}

export async function POST(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canReserveren) return NextResponse.json({ error: "Geen rechten voor afroep" }, { status: 403 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const boxIdGetal = geheelGetal(body.boxId, 1, 2_000_000_000);
  const volledigeBox = body.volledigeBox === true;
  const aantalKazen = volledigeBox ? null : geheelGetal(body.aantalKazen, 1, 100000);
  const klant = optioneleTekst(body.klant, 200);
  const opmerking = optioneleTekst(body.opmerking, 500);

  if (boxIdGetal === null) {
    return NextResponse.json({ error: "BoxID ontbreekt" }, { status: 400 });
  }
  if (!volledigeBox && aantalKazen === null) {
    return NextResponse.json({ error: "Vul een geldig aantal kazen in" }, { status: 400 });
  }
  if (klant === undefined || opmerking === undefined) {
    return NextResponse.json({ error: "Klant of opmerking is te lang" }, { status: 400 });
  }

  const box = await prisma.box.findUnique({ where: { boxId: boxIdGetal } });
  if (!box) {
    return NextResponse.json({ error: "Box niet gevonden" }, { status: 404 });
  }

  // Altijd server-side herberekenen — nooit op een client-getoond aantal
  // vertrouwen, want ondertussen kan iemand anders al iets van deze box
  // hebben afgeroepen.
  const beschikbaar = await beschikbaarVoorBox(box.boxId, box.aantalKazen);

  if (volledigeBox) {
    if (beschikbaar < box.aantalKazen) {
      return NextResponse.json(
        { error: `Deze box is al deels afgeroepen — nog maar ${beschikbaar} van de ${box.aantalKazen} kazen beschikbaar. Kies "Aantal kazen".` },
        { status: 409 }
      );
    }
  } else {
    const aantal = aantalKazen as number;
    if (aantal > beschikbaar) {
      return NextResponse.json(
        { error: `Nog maar ${beschikbaar} kazen beschikbaar van deze box (de rest is al afgeroepen)` },
        { status: 409 }
      );
    }
  }

  const afroep = await prisma.afroep.create({
    data: {
      boxId: box.boxId,
      volledigeBox,
      aantalKazen,
      klant,
      opmerking,
      gebruikerId: gebruiker.id,
    },
    include: { gebruiker: { select: { naam: true } } },
  });

  await logActiviteit(
    gebruiker,
    "Afroep",
    `Box #${box.boxId} afgeroepen (${volledigeBox ? "hele box" : `${aantalKazen} kazen`})${klant ? ` voor ${klant}` : ""}`
  );

  // Iedereen die afroeporders mag uitvoeren een seintje geven — behalve
  // degene die 'm net zelf aanmaakte, die hoeft daar geen melding over.
  await stuurPushNaarRecht(
    "ontvangtAfroepMeldingen",
    {
      title: "Nieuwe afroeporder",
      body: `Box #${box.boxId}${klant ? ` voor ${klant}` : ""} (${volledigeBox ? "hele box" : `${aantalKazen} kazen`})`,
      url: "/afroeporders",
    },
    gebruiker.id
  );

  return NextResponse.json({ afroep });
}
