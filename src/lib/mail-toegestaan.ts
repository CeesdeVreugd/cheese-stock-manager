import { prisma } from "@/lib/prisma";

// De PDF mag alleen naar: je eigen adres, een actieve gebruiker van de app, of
// een adres bij een toegestaan domein (standaard beekvreugdkaas.nl; uit te
// breiden met de omgevingsvariabele MAIL_TOEGESTANE_DOMEINEN, komma-gescheiden).
// Zo kan niemand de bedrijfsmailbox gebruiken om willekeurige adressen te mailen.
function toegestaneDomeinen(): string[] {
  const extra = (process.env.MAIL_TOEGESTANE_DOMEINEN || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  return ["beekvreugdkaas.nl", ...extra];
}

/** Mag de app een bijlage naar dit adres sturen? Eigen adres, actieve app-gebruiker of toegestaan domein. */
export async function mailAdresToegestaan(email: string, eigenEmail: string): Promise<boolean> {
  const domein = email.split("@")[1];
  if (email === eigenEmail.toLowerCase() || toegestaneDomeinen().includes(domein)) return true;
  return !!(await prisma.gebruiker.findFirst({ where: { email, status: "actief" }, select: { id: true } }));
}
