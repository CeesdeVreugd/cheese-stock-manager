import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { generateSixDigitCode, hashValue, sendLoginCode } from "@/lib/auth";
import { clientIp, teVeelVerzoeken } from "@/lib/ratelimit";
import { emailAdres } from "@/lib/valideer";

export async function POST(req: NextRequest) {
  // Begrens het aanvragen van codes per bezoeker (tegen mailbommen en het
  // massaal opwekken van geldige codes).
  if (teVeelVerzoeken(`code-ip:${clientIp(req)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Te veel pogingen. Probeer het over een paar minuten opnieuw." }, { status: 429 });
  }

  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const email = emailAdres(body.email);
  if (!email) {
    return NextResponse.json({ error: "E-mailadres ontbreekt of is ongeldig" }, { status: 400 });
  }

  const gebruiker = await prisma.gebruiker.findUnique({ where: { email } });
  // Bewust geen "bestaat niet"-melding: voorkomt dat een aanvaller kan
  // aftasten welke e-mailadressen als gebruiker bestaan.
  if (!gebruiker || gebruiker.status !== "actief") {
    return NextResponse.json({ ok: true });
  }

  // Per gebruiker maximaal 8 codes per uur: genoeg voor normaal gebruik, te
  // weinig om codes te blijven aanmaken om er één te kunnen raden.
  const recent = await prisma.loginCode.count({
    where: { gebruikerId: gebruiker.id, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recent >= 8) {
    return NextResponse.json({ ok: true });
  }

  const code = generateSixDigitCode();
  await prisma.loginCode.create({
    data: {
      gebruikerId: gebruiker.id,
      codeHash: hashValue(code),
      verlooptOp: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  try {
    await sendLoginCode(email, code, gebruiker.naam);
  } catch (err: any) {
    console.error("Inlogcode versturen mislukt:", err?.message || err);
    return NextResponse.json(
      { error: "De inlogcode kon niet verstuurd worden. Probeer het opnieuw, of neem contact op met een beheerder." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
