"use client";

import { useState } from "react";
import TerugKnop from "@/components/terug-knop";
import { fmtGetal } from "@/lib/format";

type Regel = { partijcode: string; productafkomst: string; model: string; boxen: number; kazen: number; kg: number };

const KOLOMMEN = ["A", "B", "C", "D", "E", "F", "G"];
const KOPPEN = ["Partijcode", "Productafkomst", "Model", "Aantal boxen", "Aantal kazen", "Totaal kg", "Geteld aantal kazen"];
const RECHTS = [3, 4, 5]; // kolommen met getallen (0-gebaseerd)

export default function ExcelViewer({
  titel,
  peil,
  bedrijf,
  regels,
  totaal,
  bestandsnaam,
  eigenEmail,
}: {
  titel: string;
  peil: string;
  bedrijf: { naam: string; adres: string; plaats: string };
  regels: Regel[];
  totaal: { boxen: number; kazen: number; kg: number };
  bestandsnaam: string;
  eigenEmail: string;
}) {
  const [verzendenOpen, setVerzendenOpen] = useState(false);
  const [email, setEmail] = useState(eigenEmail);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ soort: "ok" | "fout"; tekst: string } | null>(null);

  async function verstuur(e: React.FormEvent) {
    e.preventDefault();
    setBezig(true);
    setMelding(null);
    try {
      const res = await fetch("/api/voorraad/verzenden", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Versturen is niet gelukt.");
      setMelding({ soort: "ok", tekst: `Verstuurd naar ${email}.` });
    } catch (err) {
      setMelding({ soort: "fout", tekst: err instanceof Error ? err.message : "Versturen is niet gelukt." });
    } finally {
      setBezig(false);
    }
  }

  // Dezelfde regels als in het Excel-bestand (rij 1-3 kop, rij 5 tabelkop, daarna de gegevens en het totaal).
  type Rij = { cellen: string[]; soort: "tekst" | "kop" | "data" | "totaal" | "leeg" };
  const rijen: Rij[] = [
    { cellen: [titel, "", "", "", bedrijf.naam, "", ""], soort: "tekst" },
    { cellen: ["Peildatum:", peil, "", "", bedrijf.adres, "", ""], soort: "tekst" },
    { cellen: ["Gegenereerd op:", peil, "", "", bedrijf.plaats, "", ""], soort: "tekst" },
    { cellen: ["", "", "", "", "", "", ""], soort: "leeg" },
    { cellen: KOPPEN, soort: "kop" },
    ...regels.map((r): Rij => ({
      cellen: [r.partijcode, r.productafkomst, r.model, fmtGetal(r.boxen, 0), fmtGetal(r.kazen, 0), fmtGetal(r.kg, 1), ""],
      soort: "data",
    })),
    { cellen: ["Totaal", "", "", fmtGetal(totaal.boxen, 0), fmtGetal(totaal.kazen, 0), fmtGetal(totaal.kg, 1), ""], soort: "totaal" },
  ];

  const knop = "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold disabled:opacity-40";

  return (
    <div className="min-h-screen flex flex-col">
      <div className="bg-green text-white px-4 pt-6 pb-4 md:px-10 md:pt-8 rounded-b-3xl md:rounded-none print:hidden">
        <div className="flex items-center justify-between gap-3">
          <TerugKnop href="/voorraad" className="text-sm font-semibold text-white/85">
            ‹ Terug
          </TerugKnop>
          <div className="text-center min-w-0">
            <h1 className="font-serif text-lg font-semibold leading-tight truncate">{titel}</h1>
            <p className="text-xs text-white/65">Peildatum {peil}</p>
          </div>
          <div className="w-12" />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 md:flex md:justify-center">
          <a href="/api/voorraad/export" download={bestandsnaam} className={`${knop} bg-gold text-white`}>
            Downloaden
          </a>
          <button type="button" onClick={() => { setMelding(null); setVerzendenOpen(true); }} className={`${knop} bg-white/15 text-white`}>
            Mailen
          </button>
          <button type="button" onClick={() => window.print()} className={`${knop} bg-white/15 text-white`}>
            Afdrukken
          </button>
        </div>
      </div>

      <div className="flex-1 px-3 py-5 md:px-10">
        <p className="text-[11px] text-inkSoft text-center mb-3 print:hidden">{bestandsnaam} · {regels.length} partijcodes</p>
        <div className="relative max-w-5xl mx-auto overflow-x-auto rounded-xl border-[1.5px] border-line bg-white">
          <img src="/logo-emblem.png" alt="" className="absolute right-3 top-2 h-14 w-auto hidden md:block" />
          <table className="border-collapse text-sm min-w-[820px] w-full">
            <thead>
              <tr className="bg-[#f1efe8] text-[11px] text-inkSoft">
                <th className="w-9 border border-line"></th>
                {KOLOMMEN.map((k) => (
                  <th key={k} className="border border-line py-1 font-semibold">{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rijen.map((r, i) => (
                <tr key={i} className={r.soort === "kop" || r.soort === "totaal" ? "font-semibold" : ""}>
                  <td className="border border-line bg-[#f1efe8] text-center text-[11px] text-inkSoft">{i + 1}</td>
                  {r.cellen.map((c, j) => (
                    <td
                      key={j}
                      className={`border border-line px-2.5 whitespace-nowrap ${r.soort === "tekst" ? "py-1" : "py-1.5"} ${
                        RECHTS.includes(j) && (r.soort === "data" || r.soort === "totaal" || r.soort === "kop") ? "text-right" : ""
                      } ${r.soort === "kop" || r.soort === "totaal" ? "bg-[#ffd700]" : ""} ${
                        i === 0 && j === 0 ? "font-serif text-base font-semibold text-green" : ""
                      } ${i === 0 && j === 4 ? "font-semibold text-green" : ""}`}
                    >
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
              {regels.length === 0 && (
                <tr>
                  <td className="border border-line bg-[#f1efe8]"></td>
                  <td colSpan={7} className="border border-line py-4 text-center text-inkSoft">Geen voorraad.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {verzendenOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 px-4 pb-4 print:hidden" onClick={() => setVerzendenOpen(false)}>
          <form onSubmit={verstuur} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl">
            <h2 className="font-serif text-lg font-semibold text-green mb-1">Excel mailen</h2>
            <p className="text-xs text-inkSoft mb-4">{titel} wordt als Excel-bijlage per e-mail verstuurd.</p>
            <label className="block text-[11px] font-bold text-inkSoft mb-1">E-mailadres</label>
            <input
              type="email"
              required
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input mb-3"
            />
            {melding && <p className={`text-sm mb-3 ${melding.soort === "ok" ? "text-green" : "text-red-700"}`}>{melding.tekst}</p>}
            <div className="flex flex-col gap-2">
              <button type="submit" disabled={bezig} className={`${knop} bg-gold text-white py-3`}>
                {bezig ? "Bezig met versturen…" : "Verstuur per e-mail"}
              </button>
              <button type="button" onClick={() => setVerzendenOpen(false)} className={`${knop} text-inkSoft`}>
                Sluiten
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
