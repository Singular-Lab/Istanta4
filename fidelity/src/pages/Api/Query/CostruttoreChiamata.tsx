import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { FormField, FormHelp, FormInput, FormLabel, FormSelect, FormCheck, FormSwitch } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import TestoTroncato from "@/components/Base/TestoTroncato";
import EmptyState from "@/components/EmptyState";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import StatusBadge from "@/components/Base/StatusBadge";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTemaScuro } from "@/hooks/useTemaScuro";
import { ServerCall } from "../../../../lib/server_call";
import MonacoJsonViewer from "../../GestioneApi/components/test-api/MonacoJsonViewer";
import EsempiChiamata from "./EsempiChiamata";
import { SpiegazioneFunzione } from "./SpiegazioneFunzione";
import InputParametro, { valorePerServer, type ValoreUi } from "./InputParametro";
import {
  campiPerArgomenti,
  campoDelDato,
  esempiPerDato,
  indirizzoDato,
  oggettiDi,
  type ArgomentoCalcolato,
  type CampoCalcolato,
  type CampoScelto,
  type DatoCatalogo,
  type FunzioneCalcolata,
} from "./types";

const nuovoArgomento = (): ArgomentoCalcolato => ({ campo: "" });

function SezioneCampi({ dato, campi, onChange }: { dato: DatoCatalogo; campi: CampoScelto[]; onChange: (c: CampoScelto[]) => void }) {
  const [nuovo, setNuovo] = useState("");
  const delCatalogo = new Set(dato.campi.map((c) => c.campo));
  const altri = campi.filter((c) => !delCatalogo.has(c.campo));
  const scelto = (campo: string) => campi.find((c) => c.campo === campo);
  // Senza nome il campo esce nella sua posizione annidata
  const alterna = (campo: string) => onChange(scelto(campo) ? campi.filter((c) => c.campo !== campo) : [...campi, { campo, come: "" }]);
  const rinomina = (campo: string, come: string) => onChange(campi.map((c) => (c.campo === campo ? { ...c, come } : c)));
  const oggetti = oggettiDi(dato.campi);

  return (
    <Sezione
      icona="Columns3"
      titolo="Campi"
      descrizione="Se non ne scegli nessuno, la chiamata restituisce tutti i campi del dato tranne quelli a richiesta, annidati come nel catalogo. Un campo scelto esce nella sua posizione; con un nome esce piatto con quel nome."
    >
      <div className="space-y-2">
        {dato.campi.map((c) => {
          const attuale = scelto(c.campo);
          return (
            <div key={c.campo} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
              <FormCheck>
                <FormCheck.Input id={`campo-${c.campo}`} type="checkbox" checked={!!attuale} onChange={() => alterna(c.campo)} className="mr-2" />
                <FormCheck.Label htmlFor={`campo-${c.campo}`}>
                  {c.etichetta} <span className="font-mono text-xs text-slate-500">{c.campo}</span>
                  {c.suRichiesta && <span className="ml-2 text-xs text-slate-500">a richiesta</span>}
                  {c.calcolo && <span className="block text-xs text-slate-500">{c.calcolo}</span>}
                </FormCheck.Label>
              </FormCheck>
              {attuale && <FormInput aria-label={`Nome in uscita di ${c.campo}`} value={attuale.come} placeholder="Annidato" className="font-mono text-sm" onChange={(e) => rinomina(c.campo, e.target.value)} />}
            </div>
          );
        })}
        {altri.map((c) => (
          <div key={c.campo} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3">
            <code className="min-w-0 font-mono text-sm text-slate-700">
              <TestoTroncato testo={c.campo} />
            </code>
            <FormInput aria-label={`Nome in uscita di ${c.campo}`} value={c.come} placeholder="Annidato" className="font-mono text-sm" onChange={(e) => rinomina(c.campo, e.target.value)} />
            <IconButton icona="X" etichetta={`Togli ${c.campo}`} variante="outline" onClick={() => alterna(c.campo)} />
          </div>
        ))}
        {(oggetti.length > 0 || dato.campiLiberi) && (
          <div className="flex items-end gap-2 border-t border-slate-200/60 pt-3">
            <FormField
              etichetta={dato.campiLiberi ? "Un oggetto intero o un campo dell'installazione" : "Un oggetto intero"}
              aiuto={dato.campiLiberi ? "I campi dell'installazione si chiedono con il nome in snake_case: provando la query senza campi li vedi tutti." : `Esce con tutti i suoi campi: ${oggetti.join(", ")}.`}
              className="flex-1"
            >
              <FormInput
                id="campo-libero"
                list="campi-suggeriti"
                value={nuovo}
                placeholder={dato.campiLiberi ? "sezione" : oggetti[0]}
                className="font-mono text-sm"
                onChange={(e) => setNuovo(e.target.value)}
              />
            </FormField>
            <Button
              variant="outline-secondary"
              disabled={!nuovo.trim() || !!scelto(nuovo.trim())}
              onClick={() => {
                alterna(nuovo.trim());
                setNuovo("");
              }}
            >
              Aggiungi
            </Button>
          </div>
        )}
      </div>
    </Sezione>
  );
}

function RigaCalcolato({ dato, calcolato, funzioni, onChange, onTogli }: { dato: DatoCatalogo; calcolato: CampoCalcolato; funzioni: FunzioneCalcolata[]; onChange: (c: CampoCalcolato) => void; onTogli: () => void }) {
  const funzione = funzioni.find((f) => f.nome === calcolato.funzione);
  const massimo = funzione?.maxArgomenti ?? 10;
  const cambiaArg = (i: number, a: ArgomentoCalcolato) => onChange({ ...calcolato, argomenti: calcolato.argomenti.map((x, j) => (j === i ? a : x)) });
  return (
    <div className="space-y-2 rounded-card border border-slate-200 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
        <FormField etichetta="Nome in uscita">
          <FormInput aria-label="Nome del campo calcolato" value={calcolato.come} placeholder="es. sconto_intero" className="font-mono text-sm" onChange={(e) => onChange({ ...calcolato, come: e.target.value })} />
        </FormField>
        <FormField etichetta="Funzione">
          <FormSelect
            aria-label="Funzione del campo calcolato"
            value={calcolato.funzione}
            onChange={(e) => {
              const nuova = funzioni.find((f) => f.nome === e.target.value);
              const argomenti = calcolato.argomenti.slice(0, nuova?.maxArgomenti ?? 10);
              while (argomenti.length < (nuova?.minArgomenti ?? 1)) argomenti.push(nuovoArgomento());
              onChange({ ...calcolato, funzione: e.target.value as CampoCalcolato["funzione"], argomenti });
            }}
          >
            {funzioni.map((f) => <option key={f.nome} value={f.nome}>{f.titolo}</option>)}
          </FormSelect>
        </FormField>
        <IconButton icona="X" etichetta="Togli il campo calcolato" variante="outline" misura="lg" onClick={onTogli} />
      </div>
      {funzione && <SpiegazioneFunzione funzione={funzione} />}
      {calcolato.argomenti.map((a, i) => {
        // L'ultimo argomento descritto vale anche per quelli in più (unisci testi): il suo aiuto si dice una volta
        const definito = funzione?.argomenti[Math.min(i, funzione.argomenti.length - 1)];
        const etichetta = definito?.nome ?? "Argomento";
        const comeCampo = "campo" in a;
        const mancante = comeCampo && !campoDelDato(dato, a.campo);
        return (
          <div key={i} className="space-y-1">
            <div className="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-center gap-2">
              <FormSelect aria-label={`Tipo dell'argomento ${i + 1}`} value={comeCampo ? "campo" : "valore"} onChange={(e) => cambiaArg(i, e.target.value === "campo" ? { campo: "" } : { valore: "" })}>
                <option value="campo">Campo</option>
                <option value="valore">Valore fisso</option>
              </FormSelect>
              <FormInput
                aria-label={`${etichetta} ${i + 1}`}
                list={comeCampo ? "campi-suggeriti" : undefined}
                value={comeCampo ? a.campo : String(a.valore)}
                placeholder={etichetta}
                className={comeCampo ? "font-mono text-sm" : ""}
                onChange={(e) => cambiaArg(i, comeCampo ? { campo: e.target.value } : { valore: e.target.value })}
              />
              <IconButton
                icona="X"
                etichetta={`Togli l'argomento ${i + 1}`}
                variante="outline"
                disabled={calcolato.argomenti.length <= (funzione?.minArgomenti ?? 1)}
                onClick={() => onChange({ ...calcolato, argomenti: calcolato.argomenti.filter((_, j) => j !== i) })}
              />
            </div>
            {mancante ? (
              <p className="text-xs text-warning">
                Questo dato non ha il campo <code className="font-mono">{a.campo.trim()}</code>: il risultato sarà <code className="font-mono">null</code>.
              </p>
            ) : (
              definito && i < (funzione?.argomenti.length ?? 0) && <FormHelp>{etichetta}: {definito.aiuto}</FormHelp>
            )}
          </div>
        );
      })}
      {calcolato.argomenti.length < massimo && (
        <Button variant="outline-secondary" size="sm" onClick={() => onChange({ ...calcolato, argomenti: [...calcolato.argomenti, nuovoArgomento()] })}>
          <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Argomento
        </Button>
      )}
    </div>
  );
}


/** Pastiglia GET o POST + indirizzo: lo stesso segno ovunque compare una chiamata. */
export function RigaChiamata({ metodo = "GET", indirizzo }: { metodo?: string; indirizzo: string }) {
  return (
    <div className="flex items-center gap-2 overflow-x-auto rounded-control bg-ardesia-900 px-3 py-2 text-ardesia-100">
      <span className="rounded-control bg-ardesia-700 px-1.5 py-0.5 font-mono text-xs">{metodo}</span>
      <code className="whitespace-nowrap font-mono text-xs">{indirizzo}</code>
    </div>
  );
}

type Autenticazione = "sessione" | "chiave";

/** La prova con l'interfaccia chiesta mostra la pagina; con la sessione arriva anche il JSON delle stesse righe. */
type VistaProva = "pagina" | "json";

/**
 * Apre la pagina dimostrativa in una scheda nuova. La pagina non ha script e lo dice anche la sua
 * Content-Security-Policy, che vale pure aperta da qui.
 */
/**
 * La pagina dimostrativa nel tema che l'utente vede in Fidelity: da sola segue il sistema operativo, con
 * data-tema su <html> segue la scelta di chi la mostra (spec fidelity/api-per-gdo, "Interfaccia dimostrativa").
 */
export const paginaNelTema = (html: string, scuro: boolean): string =>
  html.replace(/<html(?=[\s>])/i, (tag) => `${tag} data-tema="${scuro ? "scuro" : "chiaro"}"`);

const apriPagina = (html: string) => {
  const indirizzo = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  window.open(indirizzo, "_blank", "noopener");
  // La scheda ha già letto la pagina: l'indirizzo temporaneo si libera dopo un po'
  window.setTimeout(() => URL.revokeObjectURL(indirizzo), 60_000);
};

interface EsitoProva {
  stato: number;
  ms: number;
  byte: number;
  testo: string;
  /** La pagina dimostrativa, quando la chiamata l'ha chiesta e il dato l'ha data. */
  pagina: string | null;
}

/** Un dato collegato come lo tiene l'interfaccia: parametri con segnaposto {campo}, campi separati da virgola. */
export interface CollegatoUi {
  dato: string;
  come: string;
  parametri: Record<string, string>;
  campi: string;
  uno: boolean;
}

export interface CollegatoCorpo {
  dato: string;
  come?: string;
  parametri?: Record<string, string>;
  campi?: string[];
  uno?: boolean;
}

export interface CorpoChiamata {
  parametri?: Record<string, unknown>;
  incorpora?: CollegatoCorpo[];
  /** Un percorso esce annidato; { campo, come } esce piatto con quel nome. */
  campi?: (string | { campo: string; come: string })[];
  calcolati?: CampoCalcolato[];
  ordina_per?: string;
  ordine?: "asc" | "desc";
  pagina?: number;
  righe_per_pagina?: number;
  /** Al posto del JSON, la pagina HTML dimostrativa delle stesse righe. */
  interfaccia?: boolean;
}

export interface StatoChiamata {
  valori: Record<string, ValoreUi>;
  campi: CampoScelto[];
  calcolati: CampoCalcolato[];
  ordinaPer: string;
  ordine: "asc" | "desc";
  pagina: string;
  righe: string;
  collegati: CollegatoUi[];
  /** Chiede la pagina dimostrativa, per i dati che ne hanno una. */
  interfaccia: boolean;
}

export const STATO_VUOTO: StatoChiamata = { valori: {}, campi: [], calcolati: [], ordinaPer: "", ordine: "asc", pagina: "", righe: "", collegati: [], interfaccia: false };

/** Il dato si legge solo per date (ha valida_dal e valida_al): serve almeno una delle due. */
export const perDate = (dato: DatoCatalogo) => ["valida_dal", "valida_al"].every((nome) => dato.parametri.some((p) => p.nome === nome));

/** Lo stato di partenza: per un dato con validità le date di oggi, perché senza date la chiamata è un errore. */
/** Un dato con la pagina dimostrativa parte con l'interfaccia chiesta: si spegne per la chiamata in JSON. */
export const statoIniziale = (dato: DatoCatalogo): StatoChiamata => ({
  ...STATO_VUOTO,
  ...(perDate(dato) ? { valori: { valida_dal: "oggi", valida_al: "oggi" } } : {}),
  interfaccia: Boolean(dato.interfaccia),
});

/** Il corpo della richiesta come lo vuole il server: solo quello che chi costruisce ha indicato. */
export function corpoDi(dato: DatoCatalogo, s: StatoChiamata): CorpoChiamata {
  const parametri: Record<string, unknown> = {};
  for (const p of dato.parametri) {
    const v = valorePerServer(p, s.valori[p.nome]);
    if (v !== undefined) parametri[p.nome] = v;
  }
  const corpo: CorpoChiamata = {};
  if (Object.keys(parametri).length > 0) corpo.parametri = parametri;
  const campi = s.campi.filter((c) => c.campo.trim());
  if (campi.length > 0 || s.calcolati.length > 0) {
    corpo.campi = campi.map((c) => (c.come.trim() && c.come.trim() !== c.campo.trim() ? { campo: c.campo.trim(), come: c.come.trim() } : c.campo.trim()));
  }
  if (s.calcolati.length > 0) {
    corpo.calcolati = s.calcolati.map((c) => ({
      come: c.come.trim(),
      funzione: c.funzione,
      argomenti: c.argomenti.map((a) => ("campo" in a ? { campo: a.campo.trim() } : { valore: typeof a.valore === "string" && a.valore.trim() !== "" && !Number.isNaN(Number(a.valore)) ? Number(a.valore) : a.valore })),
    }));
  }
  if (s.collegati.length > 0) {
    corpo.incorpora = s.collegati.map((c) => {
      const parametri = Object.fromEntries(Object.entries(c.parametri).filter(([, v]) => v.trim() !== ""));
      const campi = c.campi.split(",").map((x) => x.trim()).filter(Boolean);
      return {
        dato: c.dato,
        ...(c.come.trim() && c.come.trim() !== c.dato ? { come: c.come.trim() } : {}),
        ...(Object.keys(parametri).length > 0 ? { parametri } : {}),
        ...(campi.length > 0 ? { campi } : {}),
        ...(c.uno ? { uno: true } : {}),
      };
    });
  }
  if (s.ordinaPer) {
    corpo.ordina_per = s.ordinaPer;
    corpo.ordine = s.ordine;
  }
  if (s.pagina.trim()) corpo.pagina = Number(s.pagina);
  if (s.righe.trim()) corpo.righe_per_pagina = Number(s.righe);
  if (s.interfaccia && dato.interfaccia) corpo.interfaccia = true;
  return corpo;
}

/**
 * La chiamata più semplice che dice la stessa cosa: GET se bastano parametri, campi senza rinomina e ordine;
 * POST con il JSON se servono calcolati, rinomine o filtri. Il corpo è sempre quello della POST.
 */
export function richiestaDi(codice: string, corpo: CorpoChiamata): { metodo: "GET" | "POST"; indirizzo: string; json: string | null } {
  const semplice =
    !corpo.calcolati &&
    !corpo.incorpora &&
    (corpo.campi ?? []).every((c) => typeof c === "string") &&
    Object.values(corpo.parametri ?? {}).every((v) => typeof v === "string" || typeof v === "number" || typeof v === "boolean" || (Array.isArray(v) && v.every((x) => typeof x === "string")));
  if (!semplice) return { metodo: "POST", indirizzo: indirizzoDato(codice), json: JSON.stringify(corpo, null, 2) };
  const q = new URLSearchParams();
  for (const [nome, v] of Object.entries(corpo.parametri ?? {})) q.set(nome, Array.isArray(v) ? v.join(",") : String(v));
  if (corpo.campi?.length) q.set("campi", (corpo.campi as string[]).join(","));
  if (corpo.ordina_per) {
    q.set("ordina_per", corpo.ordina_per);
    if (corpo.ordine) q.set("ordine", corpo.ordine);
  }
  if (corpo.pagina) q.set("pagina", String(corpo.pagina));
  if (corpo.righe_per_pagina) q.set("righe_per_pagina", String(corpo.righe_per_pagina));
  if (corpo.interfaccia) q.set("interfaccia", "true");
  const testo = q.toString();
  return { metodo: "GET", indirizzo: `${indirizzoDato(codice)}${testo ? `?${testo}` : ""}`, json: null };
}

interface Props {
  dato: DatoCatalogo;
  /** Tutti i dati del catalogo: i dati collegati si scelgono da qui. */
  dati: DatoCatalogo[];
  funzioni: FunzioneCalcolata[];
}

export function nuovoCollegato(dato: DatoCatalogo, parametro?: string, daCampo?: string, altri?: Record<string, string>): CollegatoUi {
  // Un dato con validità vuole le date anche da collegato: quelle dell'esempio, o oggi
  const date: Record<string, string> = perDate(dato) ? { valida_dal: "oggi", valida_al: "oggi" } : {};
  return {
    dato: dato.codice,
    come: dato.codice,
    parametri: { ...date, ...(altri ?? {}), ...(parametro && daCampo ? { [parametro]: `{${daCampo}}` } : {}) },
    campi: "",
    uno: dato.rigaUnica === true,
  };
}

function SezioneCollegati({ dato, dati, collegati, onChange }: { dato: DatoCatalogo; dati: DatoCatalogo[]; collegati: CollegatoUi[]; onChange: (c: CollegatoUi[]) => void }) {
  const cambia = (i: number, parziale: Partial<CollegatoUi>) => onChange(collegati.map((c, j) => (j === i ? { ...c, ...parziale } : c)));
  const suggeriti = (dato.collegamenti ?? []).filter((c) => dati.some((d) => d.codice === c.dato));
  return (
    <Sezione
      icona="Link2"
      titolo="Dati collegati"
      descrizione="Per ogni riga della pagina legge anche altri dati, in un solo passaggio. Nei parametri scrivi {campo} per usare un campo della riga, per esempio {id}."
      azioni={
        <Button variant="outline-secondary" size="sm" disabled={collegati.length >= 3} onClick={() => onChange([...collegati, nuovoCollegato(dati[0])])}>
          <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          Dato collegato
        </Button>
      }
    >
      <div className="space-y-4">
        {suggeriti.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggeriti.map((c) => (
              <Button
                key={c.dato}
                variant="outline-secondary"
                size="sm"
                disabled={collegati.length >= 3 || collegati.some((x) => x.dato === c.dato)}
                onClick={() => onChange([...collegati, nuovoCollegato(dati.find((d) => d.codice === c.dato)!, c.parametro, c.daCampo, c.parametri)])}
              >
                {c.titolo}
              </Button>
            ))}
          </div>
        )}
        {collegati.length === 0 ? (
          <EmptyState
            compatta
            icon="Link"
            title="Nessun dato collegato"
            description="Per esempio i volantini con i loro prodotti: un solo passaggio invece di due."
          />
        ) : (
          collegati.map((c, i) => {
            const collegato = dati.find((d) => d.codice === c.dato) ?? dati[0];
            return (
              <div key={i} className="space-y-3 rounded-card border border-slate-200 p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                  <FormField etichetta="Dato">
                    <FormSelect aria-label={`Dato collegato ${i + 1}`} value={c.dato} onChange={(e) => onChange(collegati.map((x, j) => (j === i ? nuovoCollegato(dati.find((d) => d.codice === e.target.value)!) : x)))}>
                      {dati.map((d) => <option key={d.codice} value={d.codice}>{d.titolo}</option>)}
                    </FormSelect>
                  </FormField>
                  <FormField etichetta="Nome nella riga">
                    <FormInput aria-label={`Nome del dato collegato ${i + 1}`} value={c.come} className="font-mono text-sm" onChange={(e) => cambia(i, { come: e.target.value })} />
                  </FormField>
                  <IconButton
                    icona="X"
                    etichetta={`Togli il dato collegato ${i + 1}`}
                    variante="outline"
                    misura="lg"
                    onClick={() => onChange(collegati.filter((_, j) => j !== i))}
                  />
                </div>
                {collegato.parametri.map((p) => (
                  <div key={p.nome}>
                    <FormLabel>
                      {p.titolo} <code className="font-mono text-xs text-slate-500">{p.nome}</code>
                      {p.obbligatorio && <span className="ml-2 text-xs text-slate-500">obbligatorio</span>}
                    </FormLabel>
                    <FormInput
                      aria-label={`${p.titolo} del dato collegato ${i + 1}`}
                      list="campi-suggeriti"
                      value={c.parametri[p.nome] ?? ""}
                      placeholder="{id} oppure un valore"
                      className="font-mono text-sm"
                      onChange={(e) => cambia(i, { parametri: { ...c.parametri, [p.nome]: e.target.value } })}
                    />
                  </div>
                ))}
                <FormField etichetta="Campi del dato collegato">
                  <FormInput aria-label={`Campi del dato collegato ${i + 1}`} value={c.campi} placeholder="Tutti, oppure nome, prezzo, reparto" className="font-mono text-sm" onChange={(e) => cambia(i, { campi: e.target.value })} />
                </FormField>
                <FormCheck>
                  <FormCheck.Input id={`collegato-uno-${i}`} type="checkbox" checked={c.uno} onChange={(e) => cambia(i, { uno: e.target.checked })} className="mr-2" />
                  <FormCheck.Label htmlFor={`collegato-uno-${i}`}>Una riga sola (un oggetto, non un elenco)</FormCheck.Label>
                </FormCheck>
              </div>
            );
          })
        )}
      </div>
    </Sezione>
  );
}

/**
 * Costruisce una chiamata a un dato: parametri, campi (anche rinominati), campi calcolati, ordine e pagina.
 * Non salva niente: controlla quello che si compone, mostra la richiesta giusta da copiare e la prova con la
 * sessione o con una chiave incollata.
 */
export default function CostruttoreChiamata({ dato, dati, funzioni }: Props) {
  const [s, setS] = useState<StatoChiamata>(() => statoIniziale(dato));
  const [auth, setAuth] = useState<Autenticazione>("sessione");
  const [chiave, setChiave] = useState("");
  const [inCorso, setInCorso] = useState(false);
  const [esito, setEsito] = useState<EsitoProva | null>(null);
  const [vista, setVista] = useState<VistaProva>("json");
  const risultato = useRef<HTMLDivElement>(null);

  const imposta = (parziale: Partial<StatoChiamata>) => setS((x) => ({ ...x, ...parziale }));
  const corpo = useMemo(() => corpoDi(dato, s), [dato, s]);
  const richiesta = useMemo(() => richiestaDi(dato.codice, corpo), [dato.codice, corpo]);
  // Si ordina per un valore, non per un elenco: un oggetto scelto intero vale per i suoi campi
  const ordinabili = useMemo(() => dato.campi.filter((c) => c.tipo !== "elenco" && c.tipo !== "oggetto"), [dato]);
  const nomiOrdine = useMemo(() => {
    const scelti = s.campi.filter((c) => c.campo.trim()).flatMap((c) => {
      if (c.come.trim()) return [c.come.trim()];
      const sotto = ordinabili.filter((x) => x.campo.startsWith(`${c.campo.trim()}.`)).map((x) => x.campo);
      return sotto.length > 0 ? sotto : ordinabili.some((x) => x.campo === c.campo.trim()) ? [c.campo.trim()] : [];
    });
    const base = s.campi.length === 0 ? ordinabili.filter((c) => !c.suRichiesta).map((c) => c.campo) : scelti;
    return [...new Set([...base, ...s.calcolati.map((c) => c.come.trim()).filter(Boolean)])];
  }, [ordinabili, s.campi, s.calcolati]);

  // I campi con la loro etichetta, per scegliere gli argomenti dei calcolati e i campi liberi
  const suggerimenti = useMemo(() => {
    const voci = new Map(campiPerArgomenti(dato.campi).map((c) => [c.percorso, c.etichetta]));
    for (const oggetto of oggettiDi(dato.campi)) if (!voci.has(oggetto)) voci.set(oggetto, `${oggetto} intero`);
    return [...voci].map(([valore, etichetta]) => ({ valore, etichetta }));
  }, [dato]);
  const esempi = useMemo(() => esempiPerDato(dato.campi), [dato]);

  const prova = async () => {
    setInCorso(true);
    setEsito(null);
    const inizio = performance.now();
    try {
      let stato = 200;
      let risposta: unknown;
      let paginaRicevuta: string | null = null;
      if (auth === "sessione") {
        // Con la sessione: la stessa richiesta della chiave, con gli stessi controlli; con interfaccia anche la pagina
        const r = await ServerCall.post<{ data: unknown; interfaccia?: string }>(`/api-gdo/dati/${dato.codice}/prova`, corpo);
        risposta = r.data;
        paginaRicevuta = typeof r.interfaccia === "string" ? r.interfaccia : null;
      } else {
        // Come chiama chi usa la chiave: nessuna sessione, solo l'intestazione
        const url = `${ServerCall.getUrl()}${richiesta.indirizzo.replace(/^\/api/, "")}`;
        const r = await fetch(url, {
          method: richiesta.metodo,
          headers: richiesta.metodo === "GET" ? { "x-api-key": chiave.trim() } : { "x-api-key": chiave.trim(), "Content-Type": "application/json" },
          body: richiesta.json ?? undefined,
          credentials: "omit",
        });
        stato = r.status;
        // Con interfaccia la risposta riuscita è la pagina dimostrativa; un errore resta JSON
        if ((r.headers.get("content-type") ?? "").includes("text/html")) paginaRicevuta = await r.text();
        else risposta = await r.json();
      }
      const testo = risposta === undefined ? "" : JSON.stringify(risposta, null, 2);
      const byte = new Blob([auth === "chiave" && paginaRicevuta !== null ? paginaRicevuta : testo]).size;
      setEsito({ stato, ms: Math.round(performance.now() - inizio), byte, testo, pagina: paginaRicevuta });
      setVista(paginaRicevuta !== null ? "pagina" : "json");
    } catch (errore) {
      const messaggio = (errore as { message?: string })?.message ?? "Errore sconosciuto";
      const testo = JSON.stringify({ errore: messaggio }, null, 2);
      setEsito({ stato: (errore as { httpStatus?: number })?.httpStatus ?? 0, ms: Math.round(performance.now() - inizio), byte: testo.length, testo, pagina: null });
      setVista("json");
    } finally {
      setInCorso(false);
    }
  };

  const tono = !esito ? null : esito.stato >= 200 && esito.stato < 300 ? "success" : esito.stato >= 400 ? "danger" : "warning";
  const temaScuro = useTemaScuro();
  const ricevuta = esito?.pagina ?? null;
  const pagina = useMemo(() => (ricevuta === null ? null : paginaNelTema(ricevuta, temaScuro)), [ricevuta, temaScuro]);

  // La pagina dimostrativa sta a tutta larghezza sotto il costruttore: dopo la prova la vista ci arriva
  useEffect(() => {
    if (!esito?.pagina) return;
    const ferma = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    risultato.current?.scrollIntoView?.({ behavior: ferma ? "auto" : "smooth", block: "start" });
  }, [esito]);
  const manca = dato.parametri.filter((p) => p.obbligatorio && valorePerServer(p, s.valori[p.nome]) === undefined).map((p) => p.titolo);
  const mancaData = perDate(dato) && ["valida_dal", "valida_al"].every((nome) => !s.valori[nome]);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <datalist id="campi-suggeriti">
          {suggerimenti.map((c) => <option key={c.valore} value={c.valore} label={c.etichetta} />)}
        </datalist>
        <div className="flex min-w-0 flex-col gap-6">
          <Sezione icona="SlidersHorizontal" titolo="Parametri" descrizione="Quello che chi chiama manda per scegliere i dati: restano vuoti se non servono.">
            <div className="space-y-4">
              {dato.parametri.map((p) => (
                <div key={p.nome}>
                  <FormLabel htmlFor={`parametro-${p.nome}`}>
                    {p.titolo} <code className="font-mono text-xs text-slate-500">{p.nome}</code>
                    {p.obbligatorio && <span className="ml-2 text-xs text-slate-500">obbligatorio</span>}
                  </FormLabel>
                  <InputParametro parametro={p} valore={s.valori[p.nome]} onChange={(v) => imposta({ valori: { ...s.valori, [p.nome]: v } })} />
                  <FormHelp>{p.descrizione}</FormHelp>
                </div>
              ))}
            </div>
          </Sezione>

          <SezioneCampi dato={dato} campi={s.campi} onChange={(campi) => imposta({ campi })} />

          <Sezione
            icona="FunctionSquare"
            titolo="Campi calcolati"
            descrizione="Un campo calcolato aggiunge a ogni riga un campo nuovo, con il nome che scegli. Istanta Web Platform lo calcola a ogni chiamata da campi della riga, anche se non li restituisci, o da valori fissi; quando non si può calcolare vale null. Con un campo calcolato la chiamata diventa una POST con il corpo JSON."
            azioni={
              <Button variant="outline-secondary" size="sm" onClick={() => imposta({ calcolati: [...s.calcolati, { come: "", funzione: "concat", argomenti: [nuovoArgomento(), nuovoArgomento()] }] })}>
                <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Campo calcolato
              </Button>
            }
          >
            {s.calcolati.length === 0 ? (
              <EmptyState
                compatta
                icon="Calculator"
                title="Nessun campo calcolato"
                description={esempi.length > 0 ? "Parti da un esempio con i campi di questo dato, o aggiungine uno da zero." : "Aggiungine uno: per esempio due campi uniti, una data gg/mm/aaaa o un numero arrotondato."}
                azione={
                  esempi.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Esempi pronti">
                      {esempi.map((esempio) => (
                        <Button key={esempio.calcolato.come} variant="outline-secondary" size="sm" onClick={() => imposta({ calcolati: [...s.calcolati, esempio.calcolato] })}>
                          <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                          {esempio.titolo}
                        </Button>
                      ))}
                    </div>
                  )
                }
              />
            ) : (
              <div className="space-y-3">
                {s.calcolati.map((c, i) => (
                  <RigaCalcolato
                    key={i}
                    dato={dato}
                    calcolato={c}
                    funzioni={funzioni}
                    onChange={(nuovo) => imposta({ calcolati: s.calcolati.map((x, j) => (j === i ? nuovo : x)) })}
                    onTogli={() => imposta({ calcolati: s.calcolati.filter((_, j) => j !== i) })}
                  />
                ))}
              </div>
            )}
          </Sezione>

          <SezioneCollegati dato={dato} dati={dati} collegati={s.collegati} onChange={(collegati) => imposta({ collegati })} />

          {dato.interfaccia && (
            <Sezione icona="AppWindow" titolo="Risposta" descrizione="Come arrivano le righe a chi chiama.">
              <FormSwitch>
                <FormSwitch.Input id="c-interfaccia" type="checkbox" checked={s.interfaccia} onChange={(e) => imposta({ interfaccia: e.target.checked })} />
                <FormSwitch.Label htmlFor="c-interfaccia">Interfaccia dimostrativa</FormSwitch.Label>
              </FormSwitch>
              <FormHelp>
                Al posto del JSON, una pagina da guardare con le stesse righe: la chiamata aggiunge interfaccia=true. Spegnila per la chiamata in JSON, la risposta di sempre.
              </FormHelp>
            </Sezione>
          )}

          <Sezione icona="ArrowDownUp" titolo="Ordine e dimensione">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField etichetta="Ordina per">
                <FormSelect id="c-ordina" value={s.ordinaPer} onChange={(e) => imposta({ ordinaPer: e.target.value })}>
                  <option value="">Nessun ordine</option>
                  {nomiOrdine.map((n) => <option key={n} value={n}>{n}</option>)}
                </FormSelect>
              </FormField>
              <FormField etichetta="Direzione">
                <FormSelect id="c-ordine" value={s.ordine} disabled={!s.ordinaPer} onChange={(e) => imposta({ ordine: e.target.value === "desc" ? "desc" : "asc" })}>
                  <option value="asc">Crescente</option>
                  <option value="desc">Decrescente</option>
                </FormSelect>
              </FormField>
              <FormField etichetta="Pagina">
                <FormInput id="c-pagina" type="number" min={1} value={s.pagina} placeholder="1" className="tabular-nums" onChange={(e) => imposta({ pagina: e.target.value })} />
              </FormField>
              <FormField etichetta="Righe per pagina" aiuto={s.collegati.length > 0 ? "Da 1 a 50 con i dati collegati." : "Da 1 a 500."}>
                <FormInput id="c-righe" type="number" min={1} max={500} value={s.righe} placeholder="100" className="tabular-nums" onChange={(e) => imposta({ righe: e.target.value })} />
              </FormField>
            </div>
          </Sezione>
        </div>

        <div className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-4 xl:self-start">
          <Sezione icona="Terminal" titolo="La chiamata">
            <div className="space-y-4">
              <RigaChiamata metodo={richiesta.metodo} indirizzo={`${window.location.origin}${richiesta.indirizzo}`} />
              {richiesta.json && <pre className="max-h-64 overflow-auto rounded-control bg-ardesia-900 p-3 font-mono text-xs text-ardesia-100">{richiesta.json}</pre>}
              <EsempiChiamata richiesta={richiesta} />
            </div>
          </Sezione>

          <Sezione icona="Play" titolo="Prova">
            <div className="space-y-4">
              <Segmenti<Autenticazione>
                etichetta="Autenticazione"
                valore={auth}
                onChange={setAuth}
                opzioni={[{ valore: "sessione", etichetta: "La mia sessione" }, { valore: "chiave", etichetta: "Una chiave" }]}
              />
              <FormHelp>{auth === "sessione" ? "Prova la richiesta senza usare una chiave." : "Chiama l'indirizzo vero, come fa chi usa la chiave. La chiave non viene salvata."}</FormHelp>
              {auth === "chiave" && (
                <FormField etichetta="Chiave">
                  <FormInput id="prova-chiave" type="password" autoComplete="off" spellCheck={false} value={chiave} placeholder="fid_..." className="font-mono" onChange={(e) => setChiave(e.target.value)} />
                </FormField>
              )}
              {manca.length > 0 && <Alert variant="soft-warning" icona="TriangleAlert" titolo="Manca qualcosa">Parametri obbligatori: {manca.join(", ")}.</Alert>}
              {mancaData && (
                <Alert variant="soft-warning" icona="TriangleAlert" titolo="Indica almeno una data">
                  Questo dato si legge per date: scegli Valida dal, Valida al o tutte e due (anche un'espressione come oggi).
                </Alert>
              )}
              <Button variant="primary" onClick={prova} loading={inCorso} disabled={inCorso || manca.length > 0 || mancaData || (auth === "chiave" && !chiave.trim())}>
                <Lucide icon="Play" aria-hidden="true" className="mr-2 h-4 w-4" />
                Prova
              </Button>
              {esito && tono && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <StatusBadge tono={tono} etichetta={esito.stato ? String(esito.stato) : "Errore"} />
                  <span className="tabular-nums">{esito.ms} ms</span>
                  <span className="tabular-nums">{(esito.byte / 1024).toFixed(1)} KB</span>
                </div>
              )}
              {pagina !== null ? (
                <p className="text-sm text-slate-500">La pagina dimostrativa è qui sotto, a tutta larghezza.</p>
              ) : (
                <MonacoJsonViewer value={esito?.testo ?? ""} height="420px" />
              )}
            </div>
          </Sezione>
        </div>
      </div>

      {pagina !== null && (
        <div ref={risultato} className="scroll-mt-4">
          <Sezione
            icona="AppWindow"
            titolo="Risultato"
            descrizione="La pagina che riceve chi chiama con interfaccia=true."
            azioni={
              <Button variant="outline-secondary" size="sm" onClick={() => apriPagina(pagina)}>
                <Lucide icon="ExternalLink" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Apri in una nuova scheda
              </Button>
            }
          >
            <div className="space-y-4">
              {esito?.testo && (
                <Segmenti<VistaProva>
                  etichetta="Mostra"
                  valore={vista}
                  onChange={setVista}
                  opzioni={[{ valore: "pagina", etichetta: "Pagina" }, { valore: "json", etichetta: "JSON" }]}
                />
              )}
              {vista === "pagina" || !esito?.testo ? (
                /* Isolata: niente script, niente accesso a Fidelity */
                <iframe
                  title="Interfaccia dimostrativa"
                  sandbox=""
                  srcDoc={pagina}
                  className="h-[80vh] min-h-[640px] w-full rounded-control border border-slate-200 bg-white"
                />
              ) : (
                <MonacoJsonViewer value={esito.testo} height="80vh" />
              )}
            </div>
          </Sezione>
        </div>
      )}
    </div>
  );
}
