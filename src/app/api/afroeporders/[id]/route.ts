import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canReserveren) return NextResponse.json({ error: "Geen rechten voor afroep" }, { status: 403 });

  const { id } = await params;
  let body: { status?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const status = body.status;
  if (typeof status !== "string" || !["open", "uitgevoerd", "geannuleerd"].includes(status)) {
    return NextResponse.json({ error: "Ongeldige status" }, { status: 400 });
  }

  const bestaat = await prisma.afroep.findUnique({ where: { id }, select: { id: true } });
  if (!bestaat) return NextResponse.json({ error: "Afroep niet gevonden" }, { status: 404 });

  const bijgewerkt = await prisma.afroep.update({
    where: { id },
    data: {
      status: status as "open" | "uitgevoerd" | "geannuleerd",
      afgehandeldDoorId: status === "open" ? null : gebruiker.id,
      afgehandeldOp: status === "open" ? null : new Date(),
    },
    include: { gebruiker: { select: { naam: true } }, afgehandeldDoor: { select: { naam: true } } },
  });

  await logActiviteit(gebruiker, "Afroep", `Box #${bijgewerkt.boxId} op status "${status}" gezet`);

  return NextResponse.json({ afroep: bijgewerkt });
}
