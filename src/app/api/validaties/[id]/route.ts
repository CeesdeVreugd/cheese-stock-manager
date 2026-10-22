import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canBeheer) {
    return NextResponse.json({ error: "Alleen een beheerder kan validatielijsten aanpassen" }, { status: 403 });
  }

  const { id } = await params;
  // Zachte verwijdering: bestaande inslag/uitslag-historie blijft leesbaar
  // verwijzen naar deze naam (die staat als tekst in de logs, niet als koppeling).
  const item = await prisma.validatieItem.findUnique({ where: { id } });
  if (!item) return NextResponse.json({ error: "Niet gevonden" }, { status: 404 });
  await prisma.validatieItem.update({ where: { id }, data: { actief: false } });
  await logActiviteit(gebruiker, "Validatielijst", `${item.soort}: "${item.naam}" verwijderd`);

  return NextResponse.json({ ok: true });
}
