import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { FormHelp, FormInput, FormLabel, FormSelect, FormCheck } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import StatusBadge from "@/components/Base/StatusBadge";
import { useMemo, useState } from "react";
import { ServerCall } from "../../../../lib/server_call";
import MonacoJsonViewer from "../../GestioneApi/components/test-api/MonacoJsonViewer";
import EsempiChiamata from "./EsempiChiamata";
import { useOpzioniSorgenti } from "./hooks";
import InputParametro, { valorePerServer, type ValoreUi } from "./InputParametro";
import {
  indirizzoDato,
  nomeUscitaDi,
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
  const alterna = (campo: string) => onChange(scelto(campo) ? campi.filter((c) => c.campo !== campo) : [...campi, { campo, come: nomeUscitaDi(campo) }]);
  const rinomina = (campo: string, come: string) => onChange(campi.map((c) => (c.campo === campo ? { ...c, come } : c)));

  return (
    <Sezione icona="Columns3" titolo="Campi" descrizione="Se non ne scegli nessuno, la chiamata restituisce tutti i campi del dato. Altrimenti solo quelli scelti, con il nome che indichi.">
      <div className="space-y-2">
        {dato.campi.map((c) => {
          const attuale = scelto(c.campo);
          return (
            <div key={c.campo} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
              <FormCheck>
                <FormCheck.Input id={`campo-${c.campo}`} type="checkbox" checked={!!attuale} onChange={() => alterna(c.campo)} className="mr-2" />
                <FormCheck.Label htmlFor={`campo-${c.campo}`}>
                  {c.etichetta} <span className="font-mono text-xs text-slate-500">{c.campo}</span>
                </FormCheck.Label>
              </FormCheck>
              {attuale && <FormInput aria-label={`Nome in uscita di ${c.campo}`} value={attuale.come} className="font-mono text-sm" onChange={(e) => rinomina(c.campo, e.target.value)} />}
            </div>
          );
        })}
        {altri.map((c) => (
          <div key={c.campo} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3">
            <code className="truncate font-mono text-sm text-slate-700">{c.campo}</code>
            <FormInput aria-label={`Nome in uscita di ${c.campo}`} value={c.come} className="font-mono text-sm" onChange={(e) => rinomina(c.campo, e.target.value)} />
            <Button variant="outline-secondary" size="sm" aria-label={`Togli ${c.campo}`} onClick={() => alterna(c.campo)}>
              <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {dato.campiLiberi && (
          <div className="flex items-end gap-2 border-t border-slate-200/60 pt-3">
            <div className="flex-1">
              <FormLabel htmlFor="campo-libero">Un altro campo</FormLabel>
              <FormInput id="campo-libero" list="campi-suggeriti" value={nuovo} placeholder="dataFields.prezzo" className="font-mono text-sm" onChange={(e) => setNuovo(e.target.value)} />
              <FormHelp>Provando la query vedi i nomi veri dei campi dell&apos;installazione.</FormHelp>
            </div>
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

function RigaCalcolato({ calcolato, funzioni, onChange, onTogli }: { calcolato: CampoCalcolato; funzioni: FunzioneCalcolata[]; onChange: (c: CampoCalcolato) => void; onTogli: () => void }) {
  const funzione = funzioni.find((f) => f.nome === calcolato.funzione);
  const massimo = funzione?.maxArgomenti ?? 10;
  const cambiaArg = (i: number, a: ArgomentoCalcolato) => onChange({ ...calcolato, argomenti: calcolato.argomenti.map((x, j) => (j === i ? a : x)) });
  return (
    <div className="space-y-2 rounded-card border border-slate-200 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
        <div>
          <FormLabel>Nome in uscita</FormLabel>
          <FormInput aria-label="Nome del campo calcolato" value={calcolato.come} className="font-mono text-sm" onChange={(e) => onChange({ ...calcolato, come: e.target.value })} />
        </div>
        <div>
          <FormLabel>Funzione</FormLabel>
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
        </div>
        <Button variant="outline-secondary" size="sm" aria-label="Togli il campo calcolato" onClick={onTogli}>
          <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
      {funzione && <FormHelp>{funzione.descrizione}</FormHelp>}
      {calcolato.argomenti.map((a, i) => {
        const etichetta = funzione?.argomenti[Math.min(i, funzione.argomenti.length - 1)] ?? "Argomento";
        const comeCampo = "campo" in a;
        return (
          <div key={i} className="grid grid-cols-[8rem_minmax(0,1fr)_auto] items-center gap-2">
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
            <Button
              variant="outline-secondary"
              size="sm"
              aria-label={`Togli l'argomento ${i + 1}`}
              disabled={calcolato.argomenti.length <= (funzione?.minArgomenti ?? 1)}
              onClick={() => onChange({ ...calcolato, argomenti: calcolato.argomenti.filter((_, j) => j !== i) })}
            >
              <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
            </Button>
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
    <div className="flex items-center gap-2 overflow-x-auto rounded-control bg-slate-900 px-3 py-2 text-slate-100">
      <span className="rounded-control bg-slate-700 px-1.5 py-0.5 font-mono text-xs">{metodo}</span>
      <code className="whitespace-nowrap font-mono text-xs">{indirizzo}</code>
    </div>
  );
}

type Autenticazione = "sessione" | "chiave";

interface EsitoProva {
  stato: number;
  ms: number;
  byte: number;
  testo: string;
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
  campi?: (string | { campo: string; come: string })[];
  calcolati?: CampoCalcolato[];
  ordina_per?: string;
  ordine?: "asc" | "desc";
  pagina?: number;
  righe_per_pagina?: number;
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
}

export const STATO_VUOTO: StatoChiamata = { valori: {}, campi: [], calcolati: [], ordinaPer: "", ordine: "asc", pagina: "", righe: "", collegati: [] };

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
    corpo.campi = campi.map((c) => (c.come.trim() && c.come.trim() !== nomeUscitaDi(c.campo.trim()) ? { campo: c.campo.trim(), come: c.come.trim() } : c.campo.trim()));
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
  const testo = q.toString();
  return { metodo: "GET", indirizzo: `${indirizzoDato(codice)}${testo ? `?${testo}` : ""}`, json: null };
}

interface Props {
  dato: DatoCatalogo;
  /** Tutti i dati del catalogo: i dati collegati si scelgono da qui. */
  dati: DatoCatalogo[];
  funzioni: FunzioneCalcolata[];
}

function nuovoCollegato(dato: DatoCatalogo, parametro?: string, daCampo?: string): CollegatoUi {
  return {
    dato: dato.codice,
    come: dato.codice,
    parametri: parametro && daCampo ? { [parametro]: `{${daCampo}}` } : {},
    campi: "",
    uno: dato.codice === "confronto_edizione",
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
                onClick={() => onChange([...collegati, nuovoCollegato(dati.find((d) => d.codice === c.dato)!, c.parametro, c.daCampo)])}
              >
                {c.titolo}
              </Button>
            ))}
          </div>
        )}
        {collegati.length === 0 ? (
          <p className="text-slate-500">Nessun dato collegato. Per esempio i volantini con i loro insight: un solo passaggio invece di due.</p>
        ) : (
          collegati.map((c, i) => {
            const collegato = dati.find((d) => d.codice === c.dato) ?? dati[0];
            return (
              <div key={i} className="space-y-3 rounded-card border border-slate-200 p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                  <div>
                    <FormLabel>Dato</FormLabel>
                    <FormSelect aria-label={`Dato collegato ${i + 1}`} value={c.dato} onChange={(e) => onChange(collegati.map((x, j) => (j === i ? nuovoCollegato(dati.find((d) => d.codice === e.target.value)!) : x)))}>
                      {dati.map((d) => <option key={d.codice} value={d.codice}>{d.titolo}</option>)}
                    </FormSelect>
                  </div>
                  <div>
                    <FormLabel>Nome nella riga</FormLabel>
                    <FormInput aria-label={`Nome del dato collegato ${i + 1}`} value={c.come} className="font-mono text-sm" onChange={(e) => cambia(i, { come: e.target.value })} />
                  </div>
                  <Button variant="outline-secondary" size="sm" aria-label={`Togli il dato collegato ${i + 1}`} onClick={() => onChange(collegati.filter((_, j) => j !== i))}>
                    <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
                  </Button>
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
                <div>
                  <FormLabel>Campi del dato collegato</FormLabel>
                  <FormInput aria-label={`Campi del dato collegato ${i + 1}`} value={c.campi} placeholder="Tutti, oppure id, posizione.pag" className="font-mono text-sm" onChange={(e) => cambia(i, { campi: e.target.value })} />
                </div>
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
  const { data: opzioni } = useOpzioniSorgenti();
  const [s, setS] = useState<StatoChiamata>(STATO_VUOTO);
  const [auth, setAuth] = useState<Autenticazione>("sessione");
  const [chiave, setChiave] = useState("");
  const [inCorso, setInCorso] = useState(false);
  const [esito, setEsito] = useState<EsitoProva | null>(null);

  const imposta = (parziale: Partial<StatoChiamata>) => setS((x) => ({ ...x, ...parziale }));
  const corpo = useMemo(() => corpoDi(dato, s), [dato, s]);
  const richiesta = useMemo(() => richiestaDi(dato.codice, corpo), [dato.codice, corpo]);
  const nomiUscita = [...s.campi.map((c) => c.come.trim() || nomeUscitaDi(c.campo)), ...s.calcolati.map((c) => c.come.trim())].filter(Boolean);

  const suggerimenti = useMemo(() => {
    const dalServer = Array.isArray(opzioni?.campiReferenze) ? (opzioni?.campiReferenze as { expected_input: string }[]).map((c) => c.expected_input) : [];
    const file = opzioni?.campiFile ?? [];
    return [...new Set([...dato.campi.map((c) => c.campo), ...(dato.codice === "prodotti" ? dalServer : dato.codice === "file" ? file : [])])];
  }, [dato, opzioni]);

  const prova = async () => {
    setInCorso(true);
    setEsito(null);
    const inizio = performance.now();
    try {
      let stato = 200;
      let risposta: unknown;
      if (auth === "sessione") {
        // Con la sessione: la stessa richiesta della chiave, con gli stessi controlli
        const r = await ServerCall.post<{ data: unknown }>(`/api-gdo/dati/${dato.codice}/prova`, corpo);
        risposta = r.data;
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
        risposta = await r.json();
      }
      const testo = JSON.stringify(risposta, null, 2);
      setEsito({ stato, ms: Math.round(performance.now() - inizio), byte: new Blob([testo]).size, testo });
    } catch (errore) {
      const messaggio = (errore as { message?: string })?.message ?? "Errore sconosciuto";
      const testo = JSON.stringify({ errore: messaggio }, null, 2);
      setEsito({ stato: (errore as { httpStatus?: number })?.httpStatus ?? 0, ms: Math.round(performance.now() - inizio), byte: testo.length, testo });
    } finally {
      setInCorso(false);
    }
  };

  const tono = !esito ? null : esito.stato >= 200 && esito.stato < 300 ? "success" : esito.stato >= 400 ? "danger" : "warning";
  const manca = dato.parametri.filter((p) => p.obbligatorio && valorePerServer(p, s.valori[p.nome]) === undefined).map((p) => p.titolo);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <datalist id="campi-suggeriti">
        {suggerimenti.map((c) => <option key={c} value={c} />)}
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
                <InputParametro parametro={p} valore={s.valori[p.nome]} opzioni={opzioni} onChange={(v) => imposta({ valori: { ...s.valori, [p.nome]: v } })} />
                <FormHelp>{p.descrizione}</FormHelp>
              </div>
            ))}
          </div>
        </Sezione>

        <SezioneCampi dato={dato} campi={s.campi} onChange={(campi) => imposta({ campi })} />

        <Sezione
          icona="FunctionSquare"
          titolo="Campi calcolati"
          descrizione="Campi derivati, calcolati a ogni chiamata con funzioni fisse."
          azioni={
            <Button variant="outline-secondary" size="sm" onClick={() => imposta({ calcolati: [...s.calcolati, { come: "", funzione: "concat", argomenti: [nuovoArgomento(), nuovoArgomento()] }] })}>
              <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Campo calcolato
            </Button>
          }
        >
          {s.calcolati.length === 0 ? (
            <p className="text-slate-500">Nessun campo calcolato. Per esempio lo sconto in percentuale o l&apos;indirizzo completo di una foto.</p>
          ) : (
            <div className="space-y-3">
              {s.calcolati.map((c, i) => (
                <RigaCalcolato
                  key={i}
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

        <Sezione icona="ArrowDownUp" titolo="Ordine e dimensione">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <FormLabel htmlFor="c-ordina">Ordina per</FormLabel>
              <FormSelect id="c-ordina" value={s.ordinaPer} onChange={(e) => imposta({ ordinaPer: e.target.value })}>
                <option value="">{s.campi.length === 0 && s.calcolati.length === 0 ? "Nessun ordine" : "Nessun ordine"}</option>
                {[...new Set(s.campi.length === 0 ? [...dato.campi.map((c) => nomeUscitaDi(c.campo)), ...nomiUscita] : nomiUscita)].map((n) => <option key={n} value={n}>{n}</option>)}
              </FormSelect>
            </div>
            <div>
              <FormLabel htmlFor="c-ordine">Direzione</FormLabel>
              <FormSelect id="c-ordine" value={s.ordine} disabled={!s.ordinaPer} onChange={(e) => imposta({ ordine: e.target.value === "desc" ? "desc" : "asc" })}>
                <option value="asc">Crescente</option>
                <option value="desc">Decrescente</option>
              </FormSelect>
            </div>
            <div>
              <FormLabel htmlFor="c-pagina">Pagina</FormLabel>
              <FormInput id="c-pagina" type="number" min={1} value={s.pagina} placeholder="1" className="tabular-nums" onChange={(e) => imposta({ pagina: e.target.value })} />
            </div>
            <div>
              <FormLabel htmlFor="c-righe">Righe per pagina</FormLabel>
              <FormInput id="c-righe" type="number" min={1} max={500} value={s.righe} placeholder="100" className="tabular-nums" onChange={(e) => imposta({ righe: e.target.value })} />
              <FormHelp>{s.collegati.length > 0 ? "Da 1 a 50 con i dati collegati." : "Da 1 a 500."}</FormHelp>
            </div>
          </div>
        </Sezione>
      </div>

      <div className="flex min-w-0 flex-col gap-6 xl:sticky xl:top-4 xl:self-start">
        <Sezione icona="Terminal" titolo="La chiamata">
          <div className="space-y-4">
            <RigaChiamata metodo={richiesta.metodo} indirizzo={`${window.location.origin}${richiesta.indirizzo}`} />
            {richiesta.json && <pre className="max-h-64 overflow-auto rounded-control bg-slate-900 p-3 font-mono text-xs text-slate-100">{richiesta.json}</pre>}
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
              <div>
                <FormLabel htmlFor="prova-chiave">Chiave</FormLabel>
                <FormInput id="prova-chiave" type="password" autoComplete="off" spellCheck={false} value={chiave} placeholder="fid_…" className="font-mono" onChange={(e) => setChiave(e.target.value)} />
              </div>
            )}
            {manca.length > 0 && <Alert variant="soft-warning" icona="TriangleAlert" titolo="Manca qualcosa">Parametri obbligatori: {manca.join(", ")}.</Alert>}
            <Button variant="primary" onClick={prova} loading={inCorso} disabled={inCorso || manca.length > 0 || (auth === "chiave" && !chiave.trim())}>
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
            <MonacoJsonViewer value={esito?.testo ?? ""} height="420px" />
          </div>
        </Sezione>
      </div>
    </div>
  );
}
