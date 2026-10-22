// Eenvoudige begrenzing van het aantal verzoeken (in het geheugen van de
// app-container). Genoeg om uitproberen van codes/pincodes en mailbommen
// tegen te gaan; bij een herstart begint de teller opnieuw, daarom hebben
// de inlogcodes en pincodes daarnaast een tellertje in de database.

type Emmer = { tijden: number[]; venster: number };
const emmers = new Map<string, Emmer>();

/** true = te veel verzoeken (blokkeren); anders wordt dit verzoek meegeteld. */
export function teVeelVerzoeken(sleutel: string, max: number, vensterMs: number): boolean {
  const nu = Date.now();
  const emmer = emmers.get(sleutel) ?? { tijden: [], venster: vensterMs };
  emmer.venster = vensterMs;
  emmer.tijden = emmer.tijden.filter((t) => nu - t < vensterMs);
  if (emmer.tijden.length >= max) {
    emmers.set(sleutel, emmer);
    return true;
  }
  emmer.tijden.push(nu);
  emmers.set(sleutel, emmer);

  if (emmers.size > 5000) {
    for (const [k, e] of emmers) {
      if (e.tijden.every((t) => nu - t >= e.venster)) emmers.delete(k);
    }
  }
  return false;
}

/**
 * IP-adres van de bezoeker achter Nginx Proxy Manager. X-Real-IP wordt door de
 * proxy zelf gezet; de LAATSTE waarde van X-Forwarded-For is die welke de
 * proxy toevoegde (eerdere waarden kan een bezoeker zelf meesturen).
 */
export function clientIp(req: Request): string {
  const echt = req.headers.get("x-real-ip");
  if (echt) return echt.trim().slice(0, 64);
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const delen = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (delen.length) return delen[delen.length - 1].slice(0, 64);
  }
  return "onbekend";
}
