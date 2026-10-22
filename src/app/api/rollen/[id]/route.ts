import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { vereisOntgrendeldeGebruikerApi } from "@/lib/auth";
import { logActiviteit } from "@/lib/audit";
import { tekst } from "@/lib/valideer";

const PERMISSIE_VELDEN = ["canInslag", "canUitslag", "canVoorraad", "canFacturatie", "canReserveren", "canBeheer", "canActiviteiten", "ontvangtAfroepMeldingen"] as const;

function pakPermissies(body: any) {
  const data: Record<string, boolean> = {};
  for (const veld of PERMISSIE_VELDEN) {
    if (typeof body[veld] === "boolean") data[veld] = body[veld];
  }
  return data;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canBeheer) {
    return NextResponse.json({ error: "Alleen een beheerder kan rollen aanpassen" }, { status: 403 });
  }

  const { id } = await params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ongeldig verzoek" }, { status: 400 });
  }
  const permissies = pakPermissies(body);
  let nieuweNaam: string | undefined;

  if (body.naam !== undefined) {
    const schoneNaam = tekst(body.naam, 60);
    if (!schoneNaam) return NextResponse.json({ error: "Naam is ongeldig" }, { status: 400 });
    nieuweNaam = schoneNaam;
  }

  const voor = await prisma.rol.findUnique({ where: { id } });
  if (!voor) return NextResponse.json({ error: "Rol niet gevonden" }, { status: 404 });

  // Er moet altijd minstens één rol met beheerrechten overblijven die ook echt
  // aan een actieve gebruiker is gekoppeld, anders kan niemand meer beheren.
  if (permissies.canBeheer === false && voor.canBeheer) {
    const anderBeheer = await prisma.gebruiker.count({
      where: { status: "actief", rol: { canBeheer: true, id: { not: id } } },
    });
    if (anderBeheer === 0) {
      return NextResponse.json({ error: "Er moet minstens één actieve beheerder met beheerrechten overblijven" }, { status: 400 });
    }
  }

  // Als dit de rol van de ingelogde beheerder zelf is: canBeheer niet uit
  // kunnen zetten, om te voorkomen dat de laatste beheerder zichzelf
  // buitensluit.
  if (id === gebruiker.rol.id && permissies.canBeheer === false) {
    return NextResponse.json({ error: "Je kunt beheerrechten niet van je eigen rol afhalen" }, { status: 400 });
  }

  const data: Prisma.RolUpdateInput = { ...permissies };
  if (nieuweNaam) data.naam = nieuweNaam;
  const bijgewerkt = await prisma.rol.update({
    where: { id },
    data,
    include: { _count: { select: { gebruikers: true } } },
  });
  const voorWaarden = voor as unknown as Record<string, unknown>;
  const wijzigingen = [
    ...Object.entries(permissies).map(([k, v]) => `${k}: ${String(voorWaarden[k])} → ${String(v)}`),
    ...(nieuweNaam ? [`naam: ${voor.naam} → ${nieuweNaam}`] : []),
  ].join(", ");
  await logActiviteit(gebruiker, "Rol", `Rol "${bijgewerkt.naam}" aangepast (${wijzigingen || "geen wijzigingen"})`);
  return NextResponse.json({ rol: bijgewerkt });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gebruiker = await vereisOntgrendeldeGebruikerApi();
  if (!gebruiker) return NextResponse.json({ error: "Niet ingelogd" }, { status: 401 });
  if (!gebruiker.rol.canBeheer) {
    return NextResponse.json({ error: "Alleen een beheerder kan rollen verwijderen" }, { status: 403 });
  }

  const { id } = await params;
  if (id === gebruiker.rol.id) {
    return NextResponse.json({ error: "Je kunt je eigen rol niet verwijderen" }, { status: 400 });
  }

  const aantalGebruikers = await prisma.gebruiker.count({ where: { rolId: id } });
  if (aantalGebruikers > 0) {
    return NextResponse.json(
      { error: `Deze rol is nog aan ${aantalGebruikers} gebruiker(s) toegekend — wijs eerst een andere rol toe` },
      { status: 400 }
    );
  }

  const rol = await prisma.rol.findUnique({ where: { id } });
  if (!rol) return NextResponse.json({ error: "Rol niet gevonden" }, { status: 404 });
  await prisma.rol.delete({ where: { id } });
  await logActiviteit(gebruiker, "Rol", `Rol "${rol.naam}" verwijderd`);
  return NextResponse.json({ ok: true });
}
