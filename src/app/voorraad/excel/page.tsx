import { vereisOntgrendeldeGebruiker } from "@/lib/auth";
import OntgrendelGate from "@/components/ontgrendel-gate";
import GeenToegang from "@/components/geen-toegang";
import TerugKnop from "@/components/terug-knop";
import { voorraadPerPartijcode } from "@/lib/voorraad-telling";
import { fmtGetal, fmtDatumTijd } from "@/lib/format";
import ExcelKnoppen from "./excel-knoppen";

export default async function VoorraadExcelPage() {
  const gebruiker = await vereisOntgrendeldeGebruiker();
  if (!gebruiker.rol.canVoorraad) return <GeenToegang />;

  const { regels, totaal } = await voorraadPerPartijcode();
  const peil = fmtDatumTijd(new Date());

  return (
    <OntgrendelGate>
      <div className="min-h-screen px-4 py-5 md:px-10 md:py-8 md:max-w-5xl">
        <div className="flex items-center justify-between gap-3 mb-4 print:hidden">
          <TerugKnop href="/voorraad" className="text-sm font-semibold text-green">‹ Terug</TerugKnop>
          <ExcelKnoppen />
        </div>

        <h1 className="font-serif text-2xl font-semibold text-green">Voorraad per partijcode</h1>
        <p className="text-xs text-inkSoft mb-4">
          Peildatum {peil} · {fmtGetal(regels.length, 0)} partijcodes · {fmtGetal(totaal.boxen, 0)} boxen
        </p>

        <div className="overflow-x-auto rounded-2xl border-[1.5px] border-line bg-white">
          <table className="w-full text-sm border-collapse min-w-[560px]">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-inkSoft bg-greenSoft">
                <th className="py-3 px-4 font-semibold">Partijcode</th>
                <th className="py-3 px-4 font-semibold">Productafkomst</th>
                <th className="py-3 px-4 font-semibold">Model</th>
                <th className="py-3 px-4 font-semibold text-right">Boxen</th>
                <th className="py-3 px-4 font-semibold text-right">Kazen</th>
                <th className="py-3 px-4 font-semibold text-right">Totaal kg</th>
              </tr>
            </thead>
            <tbody>
              {regels.map((r) => (
                <tr key={r.partijcode} className="border-t border-line">
                  <td className="py-2 px-4 font-semibold">{r.partijcode}</td>
                  <td className="py-2 px-4">{r.productafkomst}</td>
                  <td className="py-2 px-4">{r.model}</td>
                  <td className="py-2 px-4 text-right">{fmtGetal(r.boxen, 0)}</td>
                  <td className="py-2 px-4 text-right">{fmtGetal(r.kazen, 0)}</td>
                  <td className="py-2 px-4 text-right">{fmtGetal(r.kg, 1)}</td>
                </tr>
              ))}
              {regels.length === 0 && (
                <tr><td colSpan={6} className="py-6 px-4 text-center text-inkSoft">Geen voorraad.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line bg-goldSoft font-semibold">
                <td className="py-3 px-4" colSpan={3}>Totaal</td>
                <td className="py-3 px-4 text-right">{fmtGetal(totaal.boxen, 0)}</td>
                <td className="py-3 px-4 text-right">{fmtGetal(totaal.kazen, 0)}</td>
                <td className="py-3 px-4 text-right">{fmtGetal(totaal.kg, 1)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </OntgrendelGate>
  );
}
