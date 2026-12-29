"use client";

export default function ExcelKnoppen() {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-xl border-[1.5px] border-line bg-white px-4 py-2 text-sm font-semibold"
      >
        Afdrukken
      </button>
      <a href="/api/voorraad/export" download="Voorraad_per_partijcode.xlsx" className="rounded-xl bg-green px-4 py-2 text-sm font-semibold text-white">
        Downloaden (Excel)
      </a>
    </div>
  );
}
