import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionGebruikerId, ensureDeviceId, hashValue } from "@/lib/auth";
import { getSessieUren } from "@/lib/instellingen";

export async function POST(req: NextRequest) {
  const gebruikerId = await getSessionGebruikerId();
  if (!gebruikerId) {
    return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  }

  const { pincode } = await req.json();
  if (!/^[0-9]{4,6}$/.test(pincode || "")) {
    return NextResponse.json({ error: "Pincode moet 4 tot 6 cijfers zijn" }, { status: 400 });
  }

  const deviceId = await ensureDeviceId();
  const sessieVerlooptOp = new Date(Date.now() + (await getSessieUren()) * 60 * 60 * 1000);

  await prisma.devicePincode.upsert({
    where: { gebruikerId_deviceId: { gebruikerId, deviceId } },
    update: { pincodeHash: hashValue(pincode), sessieVerlooptOp, mislukt: 0 },
    create: { gebruikerId, deviceId, pincodeHash: hashValue(pincode), sessieVerlooptOp },
  });

  // Het echte "ontgrendelen" (sessionStorage-vlag) gebeurt client-side na
  // deze response — zie components/ontgrendel-gate.tsx. De server hoeft hier
  // niets voor bij te houden.

  return NextResponse.json({ ok: true });
}
