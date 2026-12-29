import { NextResponse } from "next/server";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { maakVoorraadExcel } from "@/lib/voorraad-telling";

// Excel met de actuele voorraad per partijcode (voor de voorraadtelling).
export async function GET() {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canVoorraad) return NextResponse.json({ error: "Geen rechten voor voorraad" }, { status: 403 });

  const { bytes, bestandsnaam, regels, totaal } = await maakVoorraadExcel();
  await logActiviteit(gebruiker, "Download", `Voorraad per partijcode als Excel gedownload (${regels.length} partijcodes, ${totaal.boxen} boxen)`);

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${bestandsnaam}"`,
    },
  });
}
