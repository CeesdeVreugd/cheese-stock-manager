import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionGebruikerId, getDeviceIdReadOnly, hashValue, legacyHash, gelijk, registreerLogin } from "@/lib/auth";
import { clientIp, teVeelVerzoeken } from "@/lib/ratelimit";

// Na zoveel foute pincodes vervalt de pincode van dit toestel; daarna moet er
// opnieuw met e-mail en code worden ingelogd.
const MAX_MISLUKT = 5;

export async function POST(req: NextRequest) {
  if (teVeelVerzoeken(`pin-ip:${clientIp(req)}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "TE_VEEL", message: "Te veel pogingen. Probeer het over een paar minuten opnieuw." }, { status: 429 });
  }

  const gebruikerId = await getSessionGebruikerId();
  if (!gebruikerId) {
    return NextResponse.json({ error: "GEEN_SESSIE", message: "Log opnieuw in met e-mail." }, { status: 401 });
  }

  const deviceId = await getDeviceIdReadOnly();
  if (!deviceId) {
    return NextResponse.json({ error: "GEEN_TOESTEL", message: "Log opnieuw in met e-mail." }, { status: 401 });
  }

  let body: { pincode?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const pincode = typeof body.pincode === "string" ? body.pincode : "";
  if (!/^[0-9]{4,6}$/.test(pincode)) {
    return NextResponse.json({ error: "Pincode is verplicht" }, { status: 400 });
  }

  const devicePincode = await prisma.devicePincode.findUnique({
    where: { gebruikerId_deviceId: { gebruikerId, deviceId } },
  });

  if (!devicePincode) {
    return NextResponse.json(
      { error: "GEEN_PINCODE", message: "Nog geen pincode ingesteld op dit toestel. Log opnieuw in met e-mail." },
      { status: 401 }
    );
  }

  if (devicePincode.sessieVerlooptOp < new Date()) {
    return NextResponse.json(
      { error: "VERLOPEN", message: "Deze sessie is verlopen. Log opnieuw in met e-mail." },
      { status: 401 }
    );
  }

  const nieuweHashKlopt = gelijk(devicePincode.pincodeHash, hashValue(pincode));
  const oudeHashKlopt = !nieuweHashKlopt && gelijk(devicePincode.pincodeHash, legacyHash(pincode));

  if (!nieuweHashKlopt && !oudeHashKlopt) {
    const mislukt = devicePincode.mislukt + 1;
    if (mislukt >= MAX_MISLUKT) {
      await prisma.devicePincode.delete({ where: { id: devicePincode.id } });
      return NextResponse.json(
        { error: "GEBLOKKEERD", message: "Te vaak een onjuiste pincode. Log opnieuw in met e-mail." },
        { status: 401 }
      );
    }
    await prisma.devicePincode.update({ where: { id: devicePincode.id }, data: { mislukt } });
    return NextResponse.json({ error: "ONJUIST", message: `Onjuiste pincode. Nog ${MAX_MISLUKT - mislukt} poging${MAX_MISLUKT - mislukt === 1 ? "" : "en"}.` }, { status: 401 });
  }

  await prisma.devicePincode.update({
    where: { id: devicePincode.id },
    data: { mislukt: 0, ...(oudeHashKlopt ? { pincodeHash: hashValue(pincode) } : {}) },
  });
  await registreerLogin(gebruikerId);

  // Het echte "ontgrendelen" (sessionStorage-vlag) gebeurt client-side na
  // deze response — zie components/ontgrendel-gate.tsx.
  return NextResponse.json({ ok: true });
}
