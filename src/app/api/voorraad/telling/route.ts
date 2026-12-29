import { NextResponse } from "next/server";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { voorraadPerPartijcode, TELLING_TITEL, BEDRIJF } from "@/lib/voorraad-telling";
import { fmtDatumTijd } from "@/lib/format";

// Gegevens voor het afdrukken van de voorraad per partijcode.
export async function GET() {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canVoorraad) return NextResponse.json({ error: "Geen rechten voor voorraad" }, { status: 403 });

  const { regels, totaal } = await voorraadPerPartijcode();
  return NextResponse.json({ titel: TELLING_TITEL, bedrijf: BEDRIJF, peil: fmtDatumTijd(new Date()), regels, totaal });
}
