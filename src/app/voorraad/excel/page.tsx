import { vereisOntgrendeldeGebruiker } from "@/lib/auth";
import OntgrendelGate from "@/components/ontgrendel-gate";
import GeenToegang from "@/components/geen-toegang";
import { voorraadPerPartijcode, TELLING_TITEL, BEDRIJF } from "@/lib/voorraad-telling";
import { fmtDatumTijd } from "@/lib/format";
import ExcelViewer from "./excel-viewer";

export default async function VoorraadExcelPage() {
  const gebruiker = await vereisOntgrendeldeGebruiker();
  if (!gebruiker.rol.canVoorraad) return <GeenToegang />;

  const { regels, totaal } = await voorraadPerPartijcode();
  const peil = fmtDatumTijd(new Date());
  const dag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });

  return (
    <OntgrendelGate>
      <ExcelViewer
        titel={TELLING_TITEL}
        peil={peil}
        bedrijf={BEDRIJF}
        regels={regels}
        totaal={totaal}
        bestandsnaam={`Voorraad_per_partijcode_${dag}.xlsx`}
        eigenEmail={gebruiker.email}
      />
    </OntgrendelGate>
  );
}
