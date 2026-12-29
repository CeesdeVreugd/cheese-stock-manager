"use client";

import { fmtGetal, fmtDatumTijd } from "@/lib/format";
import { useMemo, useState } from "react";
import ExcelDialoog from "./excel-dialoog";
import QrScanner from "@/components/qr-scanner";

type Box = {
  id: string;
  boxId: number;
  productafkomst: string;
  model: string;
  partijcode: string;
  productiedatum: string; // ISO-string, meegegeven vanuit de server component
  aantalKazen: number;
  nettoGram: number;
  inslag: string; // ISO: moment van inslag
  laatsteMutatie: string; // ISO: laatste wijziging aan de box
};

function leeftijdInWeken(productiedatum: string): number {
  const ms = Date.now() - new Date(productiedatum).getTime();
  const dagen = Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
  return Math.floor(dagen / 7);
}

function fmtDatum(iso: string) {
  return new Date(iso).toLocaleDateString("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Amsterdam" });
}

type BoxStatus = {
  inslag: { datum: string; partijcode: string; productafkomst: string; model: string; aantalKazen: number } | null;
  laatsteUitslag: { datum: string; type: string; aantalKazen: number; partijcode: string } | null;
};
type ScanUitkomst = { soort: "ok" | "laden" | "weg" | "onbekend"; boxId: number; status?: BoxStatus };

function CorrectieDialoog({ box, onSluit }: { box: Box; onSluit: () => void }) {
  const [kg, setKg] = useState(String(box.nettoGram / 1000).replace(".", ","));
  const [reden, setReden] = useState("");
  const [terugwerkend, setTerugwerkend] = useState<boolean | null>(null);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState("");

  async function opslaan() {
    setFout("");
    const nettoKg = Number(kg.includes(",") ? kg.replace(/\./g, "").replace(",", ".") : kg);
    if (!Number.isFinite(nettoKg) || nettoKg <= 0) return setFout("Vul een geldig gewicht in (kg).");
    if (terugwerkend === null) return setFout("Kies hoe de facturatie met deze correctie omgaat.");
    setBezig(true);
    try {
      const res = await fetch(`/api/box/${box.boxId}/corrigeren`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nettoKg, reden, terugwerkend }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFout(data.error || "Corrigeren mislukt.");
        setBezig(false);
        return;
      }
      window.location.reload();
    } catch {
      setFout("Geen verbinding. Probeer opnieuw.");
      setBezig(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 p-3" onClick={onSluit}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-serif text-lg font-semibold text-green">Gewicht corrigeren — Box #{box.boxId}</h2>
        <p className="mt-1 text-xs text-inkSoft">
          {box.partijcode} · {box.productafkomst} · {box.aantalKazen} stuks · nu {fmtGetal(box.nettoGram / 1000, 1)} kg
        </p>

        <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-inkSoft">Juiste netto gewicht (kg)</label>
        <input
          inputMode="decimal"
          value={kg}
          onChange={(e) => setKg(e.target.value)}
          className="mt-1 w-full rounded-xl border-[1.5px] border-line px-3 py-2.5 text-base"
        />

        <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-inkSoft">Reden (optioneel)</label>
        <input
          value={reden}
          onChange={(e) => setReden(e.target.value)}
          maxLength={300}
          placeholder="Bijv. verkeerd gewogen bij inslag"
          className="mt-1 w-full rounded-xl border-[1.5px] border-line px-3 py-2.5 text-base"
        />

        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-inkSoft">Facturatie</p>
        <label className={`mt-1 flex gap-2.5 rounded-xl border-[1.5px] p-3 text-sm ${terugwerkend === false ? "border-green bg-greenSoft" : "border-line"}`}>
          <input type="radio" name="tw" checked={terugwerkend === false} onChange={() => setTerugwerkend(false)} className="mt-1" />
          <span>
            <b>Vanaf nu</b> — oude overzichten blijven zoals ze zijn. Het verschil komt als correctieregel in het overzicht van deze week en de opslag klopt vanaf morgen.
          </span>
        </label>
        <label className={`mt-2 flex gap-2.5 rounded-xl border-[1.5px] p-3 text-sm ${terugwerkend === true ? "border-green bg-greenSoft" : "border-line"}`}>
          <input type="radio" name="tw" checked={terugwerkend === true} onChange={() => setTerugwerkend(true)} className="mt-1" />
          <span>
            <b>Terugwerkend vanaf de inslag</b> — het overzicht van de inslagweek en de opslag erna worden anders als je ze opnieuw maakt. Al verstuurde PDF’s blijven wel zoals ze waren.
          </span>
        </label>

        {fout && <p className="mt-3 text-sm font-semibold text-red-700">{fout}</p>}

        <div className="mt-5 flex gap-2.5">
          <button type="button" onClick={onSluit} className="flex-1 rounded-xl border-[1.5px] border-line py-3 text-sm font-semibold">
            Annuleren
          </button>
          <button
            type="button"
            onClick={opslaan}
            disabled={bezig}
            className="flex-1 rounded-xl bg-green py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {bezig ? "Bezig…" : "Opslaan"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function VoorraadLijst({
  boxen,
  beschikbaarPerBox = {},
  kanCorrigeren = false,
  eigenEmail = "",
}: {
  boxen: Box[];
  beschikbaarPerBox?: Record<number, number>;
  kanCorrigeren?: boolean;
  eigenEmail?: string;
}) {
  const [excelOpen, setExcelOpen] = useState(false);
  const [correctieBox, setCorrectieBox] = useState<Box | null>(null);
  const [zoek, setZoek] = useState("");
  const [productafkomstFilter, setProductafkomstFilter] = useState("");
  const [leeftijdVanaf, setLeeftijdVanaf] = useState("");
  const [leeftijdTotEnMet, setLeeftijdTotEnMet] = useState("");
  const [scanning, setScanning] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [scanUitkomst, setScanUitkomst] = useState<ScanUitkomst | null>(null);

  // Alle productafkomst-waarden die op dit moment daadwerkelijk in
  // voorraad zijn — dit is de "leverancier"-achtige indeling die er in de
  // praktijk voor deze vraag toe doet (§ Validatielijsten/Productafkomst).
  const productafkomstOpties = useMemo(() => {
    return Array.from(new Set(boxen.map((b) => b.productafkomst))).sort((a, b) => a.localeCompare(b));
  }, [boxen]);

  const gefilterd = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    const vanaf = leeftijdVanaf ? Number(leeftijdVanaf) : null;
    const totEnMet = leeftijdTotEnMet ? Number(leeftijdTotEnMet) : null;

    return boxen.filter((b) => {
      if (q && !(String(b.boxId).includes(q) || b.partijcode.toLowerCase().includes(q) || b.productafkomst.toLowerCase().includes(q))) {
        return false;
      }
      if (productafkomstFilter && b.productafkomst !== productafkomstFilter) return false;
      const weken = leeftijdInWeken(b.productiedatum);
      if (vanaf !== null && weken < vanaf) return false;
      if (totEnMet !== null && weken > totEnMet) return false;
      return true;
    });
  }, [zoek, boxen, productafkomstFilter, leeftijdVanaf, leeftijdTotEnMet]);

  const totalen = useMemo(() => {
    return gefilterd.reduce(
      (acc, b) => ({ aantalKazen: acc.aantalKazen + b.aantalKazen, nettoGram: acc.nettoGram + b.nettoGram }),
      { aantalKazen: 0, nettoGram: 0 }
    );
  }, [gefilterd]);

  const filtersActief = !!(productafkomstFilter || leeftijdVanaf || leeftijdTotEnMet);

  async function scanResultaat(waarde: string) {
    setScanning(false);
    // Het label bevat alleen het BoxID; andere waarden gaan als zoektekst door.
    const nummer = /^\s*#?(\d{1,9})\s*$/.exec(waarde)?.[1];
    if (!nummer) {
      setScanUitkomst(null);
      setZoek(waarde);
      return;
    }
    const boxId = Number(nummer);
    setZoek(String(boxId));
    if (boxen.some((b) => b.boxId === boxId)) {
      setScanUitkomst({ soort: "ok", boxId });
      return;
    }
    // Niet in de lijst: vraag op wat er met deze box is gebeurd.
    setScanUitkomst({ soort: "laden", boxId });
    try {
      const res = await fetch(`/api/box/${boxId}/status`, { credentials: "same-origin" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Status ophalen mislukt");
      setScanUitkomst({ soort: data.bekend ? "weg" : "onbekend", boxId, status: data });
    } catch {
      setScanUitkomst({ soort: "weg", boxId });
    }
  }

  function wisFilters() {
    setProductafkomstFilter("");
    setLeeftijdVanaf("");
    setLeeftijdTotEnMet("");
  }

  return (
    <div>
      <div className="flex gap-2 mb-3">
        <input
          value={zoek}
          onChange={(e) => { setZoek(e.target.value); setScanUitkomst(null); }}
          placeholder="Zoek op BoxID, partijcode of productafkomst"
          className="input flex-1"
        />
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="rounded-xl bg-gold px-4 text-sm font-semibold text-white whitespace-nowrap"
        >
          Scan QR
        </button>
        <button
          type="button"
          onClick={() => setExcelOpen(true)}
          className="rounded-xl bg-green px-4 text-sm font-semibold text-white whitespace-nowrap"
        >
          Excel
        </button>
      </div>

      <button
        type="button"
        onClick={() => setFiltersOpen((v) => !v)}
        className={`text-xs font-semibold mb-3 ${filtersActief ? "text-goldDeep" : "text-inkSoft"}`}
      >
        {filtersOpen ? "Filters verbergen ▲" : `Filters op leverancier/leeftijd ${filtersActief ? "(actief)" : ""} ▼`}
      </button>

      {filtersOpen && (
        <div className="rounded-xl border-[1.5px] border-line bg-white p-3.5 mb-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-inkSoft mb-1">Productafkomst / leverancier</label>
            <select value={productafkomstFilter} onChange={(e) => setProductafkomstFilter(e.target.value)} className="input">
              <option value="">Alle</option>
              {productafkomstOpties.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-inkSoft mb-1">Leeftijd vanaf (weken)</label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={leeftijdVanaf}
              onChange={(e) => setLeeftijdVanaf(e.target.value)}
              placeholder="bv. 8"
              className="input"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-inkSoft mb-1">Leeftijd t/m (weken)</label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={leeftijdTotEnMet}
              onChange={(e) => setLeeftijdTotEnMet(e.target.value)}
              placeholder="bv. 12"
              className="input"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={wisFilters}
              disabled={!filtersActief}
              className="w-full rounded-xl border-[1.5px] border-line py-2.5 text-xs font-semibold text-inkSoft disabled:opacity-40"
            >
              Filters wissen
            </button>
          </div>
        </div>
      )}

      {scanning && <QrScanner onResult={scanResultaat} onClose={() => setScanning(false)} />}

      {scanUitkomst && (
        <div
          className={`rounded-xl px-3.5 py-3 mb-4 text-sm border-[1.5px] ${
            scanUitkomst.soort === "ok"
              ? "bg-greenSoft border-green/30 text-green"
              : scanUitkomst.soort === "laden"
              ? "bg-white border-line text-inkSoft"
              : "bg-red-50 border-red-300 text-red-800"
          }`}
        >
          {scanUitkomst.soort === "ok" && (
            <span>
              <span className="font-bold">Box #{scanUitkomst.boxId}</span> zit in de voorraad.
            </span>
          )}
          {scanUitkomst.soort === "laden" && <span>Box #{scanUitkomst.boxId} wordt gecontroleerd…</span>}
          {scanUitkomst.soort === "onbekend" && (
            <span>
              <span className="font-bold">Box #{scanUitkomst.boxId}</span> is niet bekend in de app (nooit ingeslagen).
            </span>
          )}
          {scanUitkomst.soort === "weg" && (
            <div>
              <div className="font-bold">Box #{scanUitkomst.boxId} zit niet (meer) in de voorraad.</div>
              {scanUitkomst.status?.laatsteUitslag && (
                <div className="text-xs mt-1">
                  Uitgeslagen op {fmtDatum(scanUitkomst.status.laatsteUitslag.datum)} ({scanUitkomst.status.laatsteUitslag.aantalKazen} kazen,{" "}
                  {scanUitkomst.status.laatsteUitslag.type === "volledig" ? "hele box" : "deel van de box"}
                  {scanUitkomst.status.laatsteUitslag.partijcode ? `, partij ${scanUitkomst.status.laatsteUitslag.partijcode}` : ""}).
                </div>
              )}
              {scanUitkomst.status?.inslag && (
                <div className="text-xs mt-0.5">
                  Ingeslagen op {fmtDatum(scanUitkomst.status.inslag.datum)} · {scanUitkomst.status.inslag.productafkomst} · {scanUitkomst.status.inslag.model}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {(filtersActief || zoek) && gefilterd.length > 0 && (
        <div className="rounded-xl bg-greenSoft px-3.5 py-2.5 mb-4 text-sm text-green">
          <span className="font-bold">{totalen.aantalKazen} kazen</span> in {gefilterd.length} box{gefilterd.length === 1 ? "" : "en"} ·{" "}
          {fmtGetal(totalen.nettoGram / 1000, 1)} kg totaal
        </div>
      )}

      {gefilterd.length === 0 && !scanUitkomst && <p className="text-sm text-inkSoft text-center mt-8">Geen boxen gevonden.</p>}

      {/* ---------- Mobiel: kaartjes ---------- */}
      <div className="flex flex-col gap-2.5 md:hidden">
        {gefilterd.map((box) => {
          const weken = leeftijdInWeken(box.productiedatum);
          const beschikbaar = beschikbaarPerBox[box.boxId];
          const heeftAfroep = beschikbaar !== undefined && beschikbaar < box.aantalKazen;
          return (
            <div key={box.id} className="rounded-2xl border-[1.5px] border-line bg-white p-3.5 flex gap-3">
              <img
                src={`/api/box/${box.boxId}/qr`}
                alt={`QR box ${box.boxId}`}
                className="h-16 w-16 rounded-lg border border-line flex-shrink-0"
              />
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-serif font-semibold text-green">Box #{box.boxId}</span>
                  <div className="flex items-center gap-1.5">
                    {heeftAfroep && (
                      <span
                        className={`text-[10px] font-semibold rounded-full px-2 py-0.5 ${
                          beschikbaar <= 0 ? "bg-red-100 text-red-700" : "bg-goldSoft text-goldDeep"
                        }`}
                      >
                        {beschikbaar} beschikbaar
                      </span>
                    )}
                    <span className="text-xs font-semibold">{fmtGetal(box.nettoGram / 1000, 1)} kg</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-xs">
                  <div className="text-inkSoft">PRODUCTAFKOMST</div>
                  <div className="text-inkSoft">MODEL</div>
                  <div className="font-medium">{box.productafkomst}</div>
                  <div className="font-medium">{box.model}</div>
                  <div className="text-inkSoft mt-1">PARTIJCODE</div>
                  <div className="text-inkSoft mt-1">AANTAL</div>
                  <div className="font-medium">{box.partijcode}</div>
                  <div className="font-medium">{box.aantalKazen} stuks</div>
                  <div className="text-inkSoft mt-1">PRODUCTIEDATUM</div>
                  <div className="text-inkSoft mt-1">LEEFTIJD</div>
                  <div className="font-medium">{fmtDatum(box.productiedatum)}</div>
                  <div className={`font-medium ${weken > 8 ? "text-goldDeep" : ""}`}>{weken} weken</div>
                  <div className="text-inkSoft mt-1">INSLAG</div>
                  <div className="text-inkSoft mt-1">LAATSTE MUTATIE</div>
                  <div className="font-medium">{fmtDatum(box.inslag)}</div>
                  <div className="font-medium">{fmtDatumTijd(new Date(box.laatsteMutatie))}</div>
                </div>
                {kanCorrigeren && (
                  <button type="button" onClick={() => setCorrectieBox(box)} className="mt-2.5 text-xs font-semibold text-green underline">
                    Gewicht corrigeren
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ---------- Desktop: tabel ---------- */}
      {gefilterd.length > 0 && (
        <div className="overflow-x-auto">
        <table className="hidden md:table w-full text-sm border-collapse bg-white rounded-2xl overflow-hidden border-[1.5px] border-line min-w-[900px]">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-inkSoft bg-greenSoft">
              <th className="py-3 px-4 font-semibold">QR</th>
              <th className="py-3 px-4 font-semibold">Box</th>
              <th className="py-3 px-4 font-semibold">Productafkomst</th>
              <th className="py-3 px-4 font-semibold">Model</th>
              <th className="py-3 px-4 font-semibold">Partijcode</th>
              <th className="py-3 px-4 font-semibold">Productiedatum</th>
              <th className="py-3 px-4 font-semibold text-right">Leeftijd</th>
              <th className="py-3 px-4 font-semibold text-right">Aantal</th>
              <th className="py-3 px-4 font-semibold text-right">Netto kg</th>
              <th className="py-3 px-4 font-semibold">Inslag</th>
              <th className="py-3 px-4 font-semibold">Laatste mutatie</th>
            </tr>
          </thead>
          <tbody>
            {gefilterd.map((box) => {
              const weken = leeftijdInWeken(box.productiedatum);
              const beschikbaar = beschikbaarPerBox[box.boxId];
              const heeftAfroep = beschikbaar !== undefined && beschikbaar < box.aantalKazen;
              return (
                <tr key={box.id} className="border-t border-line hover:bg-goldSoft/40">
                  <td className="py-2.5 px-4">
                    <img src={`/api/box/${box.boxId}/qr`} alt="" className="h-10 w-10 rounded border border-line" />
                  </td>
                  <td className="py-2.5 px-4 font-serif font-semibold text-green">
                    #{box.boxId}
                    {heeftAfroep && (
                      <span
                        className={`ml-2 text-[10px] font-semibold rounded-full px-2 py-0.5 ${
                          beschikbaar <= 0 ? "bg-red-100 text-red-700" : "bg-goldSoft text-goldDeep"
                        }`}
                      >
                        {beschikbaar} beschikbaar
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4">{box.productafkomst}</td>
                  <td className="py-2.5 px-4">{box.model}</td>
                  <td className="py-2.5 px-4 text-inkSoft">{box.partijcode}</td>
                  <td className="py-2.5 px-4">{fmtDatum(box.productiedatum)}</td>
                  <td className={`py-2.5 px-4 text-right ${weken > 8 ? "font-semibold text-goldDeep" : ""}`}>{weken} weken</td>
                  <td className="py-2.5 px-4 text-right">{box.aantalKazen} stuks</td>
                  <td className="py-2.5 px-4 text-right font-semibold">{fmtGetal(box.nettoGram / 1000, 1)} kg</td>
                  <td className="py-2.5 px-4 whitespace-nowrap">{fmtDatum(box.inslag)}</td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-inkSoft">{fmtDatumTijd(new Date(box.laatsteMutatie))}</td>
                  {kanCorrigeren && (
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <button type="button" onClick={() => setCorrectieBox(box)} className="text-xs font-semibold text-green underline">
                        Gewicht corrigeren
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
      {excelOpen && <ExcelDialoog eigenEmail={eigenEmail} onSluit={() => setExcelOpen(false)} />}
      {correctieBox && <CorrectieDialoog box={correctieBox} onSluit={() => setCorrectieBox(null)} />}
    </div>
  );
}
