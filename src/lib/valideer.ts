// Gedeelde invoercontroles voor de API-routes. Alles wat uit de browser komt
// wordt server-side gecontroleerd op type, lengte en bereik.

export function tekst(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : null;
}

export function optioneleTekst(v: unknown, max = 500): string | null | undefined {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") return undefined; // ongeldig
  const t = v.trim();
  if (t.length === 0) return null;
  return t.length <= max ? t : undefined;
}

export function geheelGetal(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function getal(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

export function datum(v: unknown, minJaar = 2000, dagenVooruit = 2): Date | null {
  if (typeof v !== "string" || v.length > 40) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  if (d.getUTCFullYear() < minJaar) return null;
  if (d.getTime() > Date.now() + dagenVooruit * 86_400_000) return null;
  return d;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailAdres(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 200 && EMAIL_RE.test(e) ? e : null;
}

// Push-diensten van de browsers. Alleen daarheen mag de server meldingen sturen;
// zonder deze controle kon een ingelogde gebruiker de server laten "bellen" naar
// een willekeurig (ook intern) adres.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

export function isToegestanePushEndpoint(e: unknown): e is string {
  if (typeof e !== "string" || e.length > 1500) return false;
  try {
    const u = new URL(e);
    return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

/** Alleen datum-achtige weekwaarden (bv. 2026-10-08 of een ISO-tijd) */
export function weekParam(v: unknown): Date | null {
  if (typeof v !== "string" || v.length === 0 || v.length > 40) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  const jaar = d.getUTCFullYear();
  return jaar >= 2020 && jaar <= 2100 ? d : null;
}
