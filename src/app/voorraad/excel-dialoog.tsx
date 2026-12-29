"use client";

import { useState } from "react";
import { fmtGetal } from "@/lib/format";

type Telling = {
  titel: string;
  bedrijf: { naam: string; adres: string; plaats: string };
  peil: string;
  regels: { partijcode: string; productafkomst: string; model: string; boxen: number; kazen: number; kg: number }[];
  totaal: { boxen: number; kazen: number; kg: number };
};

function esc(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function bouwHtml(d: Telling) {
  const rijen = d.regels
    .map(
      (r) =>
        `<tr><td>${esc(r.partijcode)}</td><td>${esc(r.productafkomst)}</td><td>${esc(r.model)}</td><td class="r">${fmtGetal(r.boxen, 0)}</td><td class="r">${fmtGetal(r.kazen, 0)}</td><td class="r">${fmtGetal(r.kg, 1)}</td></tr>`
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.titel)}</title><style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: Helvetica, Arial, sans-serif; color: #2b2621; font-size: 11px; margin: 0; }
    .kop { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #d9d2bf; padding-bottom: 8px; margin-bottom: 14px; }
    h1 { font-size: 18px; color: #213b2b; margin: 0 0 8px; }
    .bedrijf { text-align: right; line-height: 1.5; } .bedrijf b { color: #213b2b; }
    .bedrijf img { height: 44px; margin-top: 4px; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 0.5px solid #d9d2bf; padding: 4px 6px; text-align: left; }
    th { background: #ffd700; } tfoot td { background: #ffd700; font-weight: bold; }
    .r { text-align: right; } thead { display: table-header-group; } tr { page-break-inside: avoid; }
  </style></head><body>
  <div class="kop"><div><h1>${esc(d.titel)}</h1><div>Peildatum: ${esc(d.peil)}</div><div>Gegenereerd op: ${esc(d.peil)}</div></div>
  <div class="bedrijf"><b>${esc(d.bedrijf.naam)}</b><br>${esc(d.bedrijf.adres)}<br>${esc(d.bedrijf.plaats)}<br><img src="/logo-emblem.png" alt=""></div></div>
  <table><thead><tr><th>Partijcode</th><th>Productafkomst</th><th>Model</th><th class="r">Aantal boxen</th><th class="r">Aantal kazen</th><th class="r">Totaal kg</th></tr></thead>
  <tbody>${rijen}</tbody>
  <tfoot><tr><td colspan="3">Totaal</td><td class="r">${fmtGetal(d.totaal.boxen, 0)}</td><td class="r">${fmtGetal(d.totaal.kazen, 0)}</td><td class="r">${fmtGetal(d.totaal.kg, 1)}</td></tr></tfoot></table>
  </body></html>`;
}

export default function ExcelDialoog({ eigenEmail, onSluit }: { eigenEmail: string; onSluit: () => void }) {
  const [stap, setStap] = useState<"keuze" | "mail">("keuze");
  const [email, setEmail] = useState(eigenEmail);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<{ soort: "ok" | "fout"; tekst: string } | null>(null);

  async function afdrukken() {
    setBezig(true);
    setMelding(null);
    try {
      const res = await fetch("/api/voorraad/telling", { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Afdrukken is niet gelukt.");
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
      frame.srcdoc = bouwHtml(data as Telling);
      frame.onload = () => {
        setTimeout(() => {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          setTimeout(() => frame.remove(), 60000);
        }, 300);
      };
      document.body.appendChild(frame);
      onSluit();
    } catch (err) {
      setMelding({ soort: "fout", tekst: err instanceof Error ? err.message : "Afdrukken is niet gelukt." });
    } finally {
      setBezig(false);
    }
  }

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

  const knop = "flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 px-4 pb-4" onClick={onSluit}>
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-serif text-lg font-semibold text-green mb-1">Voorraad per partijcode</h2>
        <p className="text-xs text-inkSoft mb-4">Actuele voorraad: partijcode, aantal kazen en totaal kg.</p>

        {stap === "keuze" ? (
          <div className="flex flex-col gap-2">
            <button type="button" onClick={afdrukken} disabled={bezig} className={`${knop} bg-green text-white`}>
              {bezig ? "Bezig…" : "Afdrukken"}
            </button>
            <button type="button" onClick={() => { setMelding(null); setStap("mail"); }} className={`${knop} bg-green text-white`}>
              Mailen
            </button>
            <a href="/api/voorraad/export" download className={`${knop} bg-gold text-white`} onClick={() => setTimeout(onSluit, 400)}>
              Opslaan (Excel)
            </a>
            {melding && <p className="text-sm text-red-700">{melding.tekst}</p>}
            <button type="button" onClick={onSluit} className={`${knop} text-inkSoft`}>
              Sluiten
            </button>
          </div>
        ) : (
          <form onSubmit={verstuur}>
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
              <button type="submit" disabled={bezig} className={`${knop} bg-gold text-white`}>
                {bezig ? "Bezig met versturen…" : "Verstuur Excel per e-mail"}
              </button>
              <button type="button" onClick={() => { setMelding(null); setStap("keuze"); }} className={`${knop} text-inkSoft`}>
                ‹ Terug
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
