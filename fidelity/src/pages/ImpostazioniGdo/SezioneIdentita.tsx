import Button from "@/components/Base/Button";
import { FormField, FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import SceltaFile from "@/components/Base/SceltaFile";
import Sezione from "@/components/Base/Sezione";
import PermissionGate from "@/components/PermissionGate";
import { useNotification } from "@/context/NotificationContext";
import { indirizzoIconaGdo, useCaricaIconaGdo, useSalvaIdentitaGdo } from "@/query/impostazioniGdo";
import { useState } from "react";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { LUNGHEZZA_MASSIMA_NOME_GDO, type ImpostazioniGdo } from "../../../lib/impostazioniGdo/tipi";
import { monogramma } from "./file";
import { useBozza } from "./useBozza";

const ESADECIMALE = /^#[0-9a-f]{6}$/i;
/** Colore mostrato dal selettore quando la GDO non ne ha uno: il selettore non conosce il "nessuno". */
const COLORE_NEUTRO = "#64748b";

interface SezioneIdentitaProps {
  gdo: ImpostazioniGdo["gdo"];
  identita: ImpostazioniGdo["identita"];
}

/**
 * Nome, codice (sola lettura), colore e icona SVG della GDO. Il codice è il CLIENT_ID dell'installazione:
 * sceglie la libreria agenzia e riconosce la GDO del cliente, così il nome si può cambiare liberamente.
 */
function SezioneIdentita({ gdo, identita }: SezioneIdentitaProps) {
  const { showNotification } = useNotification();
  const salva = useSalvaIdentitaGdo();
  const caricaIcona = useCaricaIconaGdo();
  const { bozza, setBozza, modificata } = useBozza({ nome: gdo.nome, colore: identita.colore });
  // Testo del colore mentre lo si scrive: finché non è un #rrggbb valido la bozza resta com'era
  const [testoColore, setTestoColore] = useState<string | null>(null);
  const [versioneIcona, setVersioneIcona] = useState(0);

  const coloreScritto = testoColore ?? bozza.colore ?? "";
  const erroreColore =
    testoColore !== null && testoColore.trim() !== "" && !ESADECIMALE.test(testoColore.trim())
      ? "Scrivi il colore come #rrggbb, per esempio #c62828."
      : undefined;
  const erroreNome = bozza.nome.trim() === "" ? "Il nome della GDO è obbligatorio." : undefined;

  const scriviColore = (testo: string) => {
    setTestoColore(testo);
    const pulito = testo.trim();
    if (pulito === "") setBozza((b) => ({ ...b, colore: null }));
    else if (ESADECIMALE.test(pulito)) setBozza((b) => ({ ...b, colore: pulito.toLowerCase() }));
  };

  const salvaIdentita = () =>
    salva.mutate(
      { colore: bozza.colore, nome: bozza.nome.trim() },
      {
        onSuccess: () => {
          setTestoColore(null);
          showNotification("Identità della GDO salvata", { variant: "success" });
        },
        onError: (errore) => showNotification({ titolo: "Identità non salvata", dettaglio: errore.message }, { variant: "error" }),
      }
    );

  const scegliIcona = (file: File) => {
    if (file.type !== "image/svg+xml" && !file.name.toLowerCase().endsWith(".svg")) {
      showNotification("L'icona della GDO deve essere un file SVG", { variant: "warning" });
      return;
    }
    caricaIcona.mutate(file, {
      onSuccess: () => {
        setVersioneIcona((v) => v + 1);
        showNotification(
          { titolo: "Icona della GDO aggiornata", dettaglio: "La barra in alto la mostra dal prossimo caricamento della pagina." },
          { variant: "success" }
        );
      },
      onError: (errore) => showNotification({ titolo: "Icona non caricata", dettaglio: errore.message }, { variant: "error" }),
    });
  };

  return (
    <Sezione
      id="identita"
      className="scroll-mt-24"
      icona="Fingerprint"
      titolo="Identità della GDO"
      descrizione="Il nome, il colore e l'icona con cui Fidelity presenta la GDO, e il codice dell'installazione."
      azioni={
        <Button
          variant="primary"
          size="sm"
          onClick={salvaIdentita}
          loading={salva.isPending}
          disabled={!modificata || !!erroreColore || !!erroreNome || salva.isPending}
        >
          Salva identità
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <FormField etichetta="Nome" errore={erroreNome} aiuto={erroreNome ? undefined : "Compare nella barra in alto e negli elenchi delle GDO."}>
          <FormInput
            type="text"
            value={bozza.nome}
            maxLength={LUNGHEZZA_MASSIMA_NOME_GDO}
            onChange={(e) => setBozza((b) => ({ ...b, nome: e.target.value }))}
          />
        </FormField>

        <FormField
          etichetta="Codice"
          aiuto="Sola lettura: è il CLIENT_ID dell'installazione. Sceglie la libreria agenzia e fa riconoscere la GDO del cliente, qualunque sia il nome."
        >
          <FormInput type="text" value={gdo.codice ?? ""} placeholder="Nessun codice" readOnly className="font-mono" />
        </FormField>

        <FormField
          etichetta="Colore della GDO"
          errore={erroreColore}
          aiuto={bozza.colore ? undefined : "Nessun colore: Fidelity usa quello predefinito."}
          className="min-w-0"
        >
          <CampoColore
            colore={bozza.colore ?? COLORE_NEUTRO}
            testo={coloreScritto}
            onScegli={(colore) => {
              setTestoColore(null);
              setBozza((b) => ({ ...b, colore }));
            }}
            onScrivi={scriviColore}
            onBlur={() => !erroreColore && setTestoColore(null)}
            onTogli={
              bozza.colore
                ? () => {
                    setTestoColore(null);
                    setBozza((b) => ({ ...b, colore: null }));
                  }
                : undefined
            }
          />
        </FormField>

        <div className="flex flex-col">
          <span className="mb-2 inline-block">Icona</span>
          <div className="flex items-center gap-3">
            {gdo.haIcona ? (
              <img
                src={`${indirizzoIconaGdo()}?v=${versioneIcona}`}
                alt={`Icona di ${gdo.nome}`}
                className="h-12 w-12 flex-none rounded-control border border-slate-200 bg-white object-contain p-1"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex h-12 w-12 flex-none items-center justify-center rounded-control text-sm font-semibold text-white"
                style={{ backgroundColor: bozza.colore ?? COLORE_NEUTRO }}
              >
                {monogramma(gdo.nome)}
              </span>
            )}
            <PermissionGate permission={PERMESSI.GDO.UPLOAD_ICONA} mode="disable">
              <SceltaFile
                etichetta="Carica SVG"
                accept=".svg,image/svg+xml"
                size="sm"
                loading={caricaIcona.isPending}
                onScelta={(file) => scegliIcona(file[0])}
              />
            </PermissionGate>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {gdo.haIcona ? "Compare nella barra in alto." : "Nessuna icona caricata."} SVG, si salva appena la carichi.
          </p>
        </div>
      </div>
    </Sezione>
  );
}

export default SezioneIdentita;

interface CampoColoreProps {
  colore: string;
  testo: string;
  onScegli: (colore: string) => void;
  onScrivi: (testo: string) => void;
  onBlur: () => void;
  onTogli?: () => void;
  // id e attributi aria arrivano da FormField e vanno sul campo di testo
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
}

/** Campione del colore, codice esadecimale e comando per toglierlo, sulla stessa riga sotto l'etichetta. */
function CampoColore({ colore, testo, onScegli, onScrivi, onBlur, onTogli, ...attributiCampo }: CampoColoreProps) {
  return (
    <div className="flex items-center gap-2">
      <FormInput
        type="color"
        aria-label="Scegli il colore della GDO"
        value={colore}
        onChange={(e) => onScegli(e.target.value.toLowerCase())}
      />
      <FormInput
        {...attributiCampo}
        type="text"
        placeholder="#rrggbb"
        value={testo}
        onChange={(e) => onScrivi(e.target.value)}
        onBlur={onBlur}
        className="font-mono"
      />
      {onTogli && <IconButton icona="X" etichetta="Togli il colore della GDO" variante="outline" misura="lg" className="h-[38px] w-[38px]" onClick={onTogli} />}
    </div>
  );
}
