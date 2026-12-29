import { NextRequest, NextResponse } from "next/server";
import { vereisOntgrendeldeGebruikerApi, sendFacturatieOverzicht } from "@/lib/auth";
import { huidigeGeneratieDatum } from "@/lib/facturatie";
import { logActiviteit } from "@/lib/audit";
import { maakFacturatiePdf } from "@/lib/facturatie-pdf";
import { mailAdresToegestaan } from "@/lib/mail-toegestaan";
import { teVeelVerzoeken } from "@/lib/ratelimit";
import { emailAdres, weekParam } from "@/lib/valideer";

export async function POST(req: NextRequest) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canFacturatie) return NextResponse.json({ error: "Geen rechten voor facturatie" }, { status: 403 });

  if (teVeelVerzoeken(`verzenden:${gebruiker.id}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Je hebt het maximum aantal verzendingen per uur bereikt. Probeer het later opnieuw." }, { status: 429 });
  }

  let body: { week?: unknown; email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const email = emailAdres(body.email);
  if (!email) {
    return NextResponse.json({ error: "Vul een geldig e-mailadres in." }, { status: 400 });
  }
  const generatieDatum = weekParam(body.week) ?? huidigeGeneratieDatum();

  if (!(await mailAdresToegestaan(email, gebruiker.email))) {
    return NextResponse.json(
      { error: "Dit e-mailadres is niet toegestaan. Gebruik je eigen adres, het adres van een collega of een @beekvreugdkaas.nl-adres." },
      { status: 400 }
    );
  }

  try {
    const { bytes, label } = await maakFacturatiePdf(generatieDatum);
    await sendFacturatieOverzicht(email, gebruiker.naam, label.pdfWeek, label.pdfRange, label.bestandsnaam, bytes);
    await logActiviteit(gebruiker, "Verzenden", `Facturatieoverzicht ${label.pdfWeek} (${label.pdfRange}) per e-mail verstuurd naar ${email}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Facturatieoverzicht versturen mislukt:", err);
    return NextResponse.json({ error: "Versturen is niet gelukt. Probeer het later opnieuw." }, { status: 500 });
  }
}
