import { NextRequest, NextResponse } from "next/server";
import { vereisOntgrendeldeGebruikerApi, sendVoorraadExcel } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { teVeelVerzoeken } from "@/lib/ratelimit";
import { emailAdres } from "@/lib/valideer";
import { mailAdresToegestaan } from "@/lib/mail-toegestaan";
import { maakVoorraadExcel } from "@/lib/voorraad-telling";

export async function POST(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canVoorraad) return NextResponse.json({ error: "Geen rechten voor voorraad" }, { status: 403 });

  if (teVeelVerzoeken(`verzenden:${gebruiker.id}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Je hebt het maximum aantal verzendingen per uur bereikt. Probeer het later opnieuw." }, { status: 429 });
  }

  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const email = emailAdres(body.email);
  if (!email) return NextResponse.json({ error: "Vul een geldig e-mailadres in." }, { status: 400 });
  if (!(await mailAdresToegestaan(email, gebruiker.email))) {
    return NextResponse.json(
      { error: "Dit e-mailadres is niet toegestaan. Gebruik je eigen adres, het adres van een collega of een @beekvreugdkaas.nl-adres." },
      { status: 400 }
    );
  }

  try {
    const { bytes, bestandsnaam, peil } = await maakVoorraadExcel();
    await sendVoorraadExcel(email, gebruiker.naam, peil, bestandsnaam, bytes);
    await logActiviteit(gebruiker, "Verzenden", `Voorraad per partijcode (Excel) per e-mail verstuurd naar ${email}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Voorraad-Excel versturen mislukt:", err);
    return NextResponse.json({ error: "Versturen is niet gelukt. Probeer het later opnieuw." }, { status: 500 });
  }
}
