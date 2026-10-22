import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashValue, gelijk, setSessionCookie, ensureDeviceId, registreerLogin } from "@/lib/auth";
import { getSessieUren } from "@/lib/instellingen";
import { clientIp, teVeelVerzoeken } from "@/lib/ratelimit";
import { emailAdres } from "@/lib/valideer";

// Na zoveel foute pogingen vervalt de code die is aangevraagd; er is dan een
// nieuwe code nodig. Dat houdt het raden van een 6-cijferige code kansloos.
const MAX_POGINGEN_PER_CODE = 5;

export async function POST(req: NextRequest) {
  if (teVeelVerzoeken(`verify-ip:${clientIp(req)}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Te veel pogingen. Probeer het over een paar minuten opnieuw." }, { status: 429 });
  }

  let body: { email?: unknown; code?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const email = emailAdres(body.email);
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^[0-9]{6}$/.test(code)) {
    return NextResponse.json({ error: "E-mail en een code van 6 cijfers zijn verplicht" }, { status: 400 });
  }

  const gebruiker = await prisma.gebruiker.findUnique({ where: { email } });
  if (!gebruiker || gebruiker.status !== "actief") {
    return NextResponse.json({ error: "Ongeldige of verlopen code" }, { status: 401 });
  }

  const actieveCodes = await prisma.loginCode.findMany({
    where: { gebruikerId: gebruiker.id, gebruikt: false, verlooptOp: { gt: new Date() }, pogingen: { lt: MAX_POGINGEN_PER_CODE } },
  });
  const codeHash = hashValue(code);
  const loginCode = actieveCodes.find((c) => gelijk(c.codeHash, codeHash));

  if (!loginCode) {
    // Foute poging: telt mee voor elke nog geldige code van deze gebruiker.
    if (actieveCodes.length > 0) {
      await prisma.loginCode.updateMany({
        where: { id: { in: actieveCodes.map((c) => c.id) } },
        data: { pogingen: { increment: 1 } },
      });
    }
    return NextResponse.json({ error: "Ongeldige of verlopen code" }, { status: 401 });
  }

  // Een code werkt één keer. updateMany met voorwaarde voorkomt dat twee
  // gelijktijdige verzoeken dezelfde code allebei gebruiken.
  const gebruiktNu = await prisma.loginCode.updateMany({
    where: { id: loginCode.id, gebruikt: false },
    data: { gebruikt: true },
  });
  if (gebruiktNu.count !== 1) {
    return NextResponse.json({ error: "Ongeldige of verlopen code" }, { status: 401 });
  }
  // Overige nog openstaande codes van deze gebruiker laten we meteen vervallen.
  await prisma.loginCode.updateMany({ where: { gebruikerId: gebruiker.id, gebruikt: false }, data: { gebruikt: true } });

  await setSessionCookie(gebruiker.id);
  const deviceId = await ensureDeviceId();
  await registreerLogin(gebruiker.id);

  // Pincode onthouden: heeft deze persoon op dit toestel al eerder een pincode
  // ingesteld, dan blijft die staan en geldt hij opnieuw voor de nieuwe
  // inlogperiode — er hoeft geen nieuwe pincode te worden gekozen.
  const bestaand = await prisma.devicePincode.findUnique({
    where: { gebruikerId_deviceId: { gebruikerId: gebruiker.id, deviceId } },
  });
  if (bestaand) {
    const uren = await getSessieUren();
    await prisma.devicePincode.update({
      where: { id: bestaand.id },
      data: { sessieVerlooptOp: new Date(Date.now() + uren * 60 * 60 * 1000), mislukt: 0 },
    });
  }

  return NextResponse.json({ ok: true, heeftPincode: !!bestaand });
}
