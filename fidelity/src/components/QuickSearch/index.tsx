import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { Menu } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import { FormInput } from "@/components/Base/Form";
import Spinner from "@/components/Base/Spinner";
import EmptyState from "@/components/EmptyState";
import {
  DialogPanel,
  Dialog as HeadlessDialog,
  Transition,
  TransitionChild,
} from "@headlessui/react";
import {
  Fragment,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { etichettaScorciatoiaRicerca } from "./scorciatoia";
import { siApreInNuovaScheda } from "../../../lib/accessi/pagine";
import { ServerCall } from "../../../lib/server_call";
import {
  GRUPPI_RICERCA_VELOCE,
  LUNGHEZZA_MINIMA_RICERCA_VELOCE,
  pertinenzaRicerca,
  preparaTestoDaCercare,
  RISULTATI_PER_GRUPPO_RICERCA_VELOCE,
  testoRicercaVeloce,
  type GruppoRicercaVeloce,
  type RisultatoRicercaVeloce,
  type RispostaRicercaVeloce,
} from "../../../lib/ricercaVeloce";

interface MainProps {
  quickSearch: boolean;
  setQuickSearch: (val: boolean) => void;
}

/** Una pagina del menu dell'utente, come la restituisce /get_quick_search_settings. */
interface SearchItem {
  id: string; // optional placeholder, not usato per l'indicizzazione
  title: string;
  path: string;
  icon: string;
  category: string;
  description?: string;
  icon_color?: string;
}

/** Una riga della lista: una pagina del menu o un contenuto trovato dal server. */
interface VoceRicerca {
  chiave: string;
  titolo: string;
  descrizione?: string | null;
  /** Codice tecnico mostrato prima della descrizione (titolo tecnico del kit). */
  codice?: string | null;
  percorso: string;
  icona: string;
  coloreIcona?: string;
}

interface GruppoVoci {
  chiave: string;
  intestazione: string;
  voci: VoceRicerca[];
  /** Quante voci corrispondono in tutto: oltre quelle mostrate si scrive "e altri N". */
  totale: number;
}

interface SuggestionItem {
  term: string;
  icon: string;
}

/** Ritardo dopo l'ultimo tasto prima di chiedere i contenuti al server. */
export const RITARDO_RICERCA_VELOCE_MS = 250;

/** Per quanto le pagine del menu valgono senza richiederle: un permesso cambiato si vede entro questo tempo. */
const DURATA_PAGINE_MS = 5 * 60 * 1000;

const INTESTAZIONE_GRUPPO: Readonly<Record<GruppoRicercaVeloce, string>> = {
  promozioni: "Promozioni",
  kit: "Kit in lavorazione",
  ordiniStampa: "Ordini di stampa",
  volantini: "Volantini",
  puntiVendita: "Punti vendita",
};

const ICONA_GRUPPO: Readonly<Record<GruppoRicercaVeloce, { icona: string; colore: string }>> = {
  promozioni: { icona: "Activity", colore: "orange" },
  kit: { icona: "Box", colore: "green" },
  ordiniStampa: { icona: "Truck", colore: "purple" },
  volantini: { icona: "FileText", colore: "blue" },
  puntiVendita: { icona: "Store", colore: "teal" },
};

// -------- utility ---------------------------------------------------------
const getIconColorClass = (iconColor?: string): string => {
  if (!iconColor) return "text-slate-500";
  const colorMap: Record<string, string> = {
    green: "text-green-500",
    blue: "text-blue-500",
    red: "text-red-500",
    yellow: "text-yellow-500",
    purple: "text-purple-500",
    pink: "text-pink-500",
    indigo: "text-indigo-500",
    gray: "text-slate-500",
    slate: "text-slate-500",
    zinc: "text-zinc-500",
    neutral: "text-neutral-500",
    stone: "text-stone-500",
    orange: "text-orange-500",
    amber: "text-amber-500",
    lime: "text-lime-500",
    emerald: "text-emerald-500",
    teal: "text-teal-500",
    cyan: "text-cyan-500",
    sky: "text-sky-500",
    violet: "text-violet-500",
    fuchsia: "text-fuchsia-500",
    rose: "text-rose-500",
  };
  return colorMap[iconColor] ?? "text-slate-500";
};

const FALLBACK_PRIMARY_SUGGESTIONS: SuggestionItem[] = [
  { term: "dashboard", icon: "LayoutDashboard" },
  { term: "promozioni", icon: "Activity" },
  // Le pagine Materiali sono diventate le viste Volantini e POP: "materiali" non trova più nulla nel menu
  { term: "pop", icon: "FolderOpen" },
  { term: "volantini", icon: "FileText" },
  { term: "ordini", icon: "PackagePlus" },
  { term: "impostazioni", icon: "Settings" },
];

const FALLBACK_EXTRA_SUGGESTIONS: SuggestionItem[] = [
  { term: "utenti", icon: "Users" },
  { term: "permessi", icon: "Shield" },
  { term: "documentazione", icon: "BookOpen" },
];

const formatSuggestionLabel = (term: string): string =>
  term
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const voceDaPagina = (pagina: SearchItem): VoceRicerca => ({
  chiave: `pagina:${pagina.path}`,
  titolo: pagina.title,
  descrizione: pagina.description || pagina.category || null,
  percorso: pagina.path,
  icona: pagina.icon || "FileText",
  coloreIcona: pagina.icon_color,
});

const voceDaRisultato = (gruppo: GruppoRicercaVeloce, risultato: RisultatoRicercaVeloce): VoceRicerca => ({
  chiave: `${gruppo}:${risultato.id}`,
  titolo: risultato.titolo,
  descrizione: risultato.descrizione,
  codice: risultato.codice,
  percorso: risultato.percorso,
  icona: ICONA_GRUPPO[gruppo].icona,
  coloreIcona: ICONA_GRUPPO[gruppo].colore,
});

/** Il valore dopo `ritardo` millisecondi senza cambiamenti: il server non riceve una richiesta a ogni tasto. */
function useValoreRitardato<T>(valore: T, ritardo: number): T {
  const [ritardato, setRitardato] = useState(valore);
  useEffect(() => {
    const attesa = setTimeout(() => setRitardato(valore), ritardo);
    return () => clearTimeout(attesa);
  }, [valore, ritardo]);
  return ritardato;
}

// ==========================================================================
function Main({ quickSearch, setQuickSearch }: MainProps) {
  // --------------------- state -------------------------------------------
  const [search, setSearch] = useState("");
  const [recentPages, setRecentPages] = useState<VoceRicerca[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const keyTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const navigate = useNavigate();

  // Il testo come lo cerca il server: senza spazi ai lati e troncato
  const testo = testoRicercaVeloce(search);
  const testoRitardato = useValoreRitardato(testo, RITARDO_RICERCA_VELOCE_MS);
  const cercaSulServer = testoRitardato.length >= LUNGHEZZA_MINIMA_RICERCA_VELOCE;

  // ------------------- pagine del menu -----------------------------------
  // Si leggono all'apertura della ricerca e valgono 5 minuti: riaprendola dopo si rileggono
  const { data: quickSearchSettings } = useQuery<SearchItem[], Error>({
    queryKey: ["quickSearchSettings"],
    queryFn: () => ServerCall.get<SearchItem[]>("/get_quick_search_settings"),
    enabled: quickSearch,
    staleTime: DURATA_PAGINE_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // ------------------- contenuti dal server ------------------------------
  // Nessuna cache sul server: ogni testo nuovo e' una lettura dei dati correnti. Mentre arriva la
  // risposta restano i risultati del testo precedente.
  const ricerca = useQuery<RispostaRicercaVeloce, Error>({
    queryKey: ["ricercaVeloce", testoRitardato],
    queryFn: ({ signal }) =>
      ServerCall.get<RispostaRicercaVeloce>(`/ricerca-veloce?q=${encodeURIComponent(testoRitardato)}`, signal),
    enabled: cercaSulServer,
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const testoLungo = testo.length >= LUNGHEZZA_MINIMA_RICERCA_VELOCE;
  const mostraServer = testoLungo && cercaSulServer;
  const caricamento = testoLungo && (testo !== testoRitardato || (cercaSulServer && ricerca.isFetching));
  const erroreRicerca = mostraServer && ricerca.isError ? ricerca.error : null;

  // ------------------- derive results ------------------------------------
  const pagineTrovate = useMemo(() => {
    if (!testo || !quickSearchSettings) return [];
    const cercato = preparaTestoDaCercare(testo);
    return quickSearchSettings
      .map((pagina, posizione) => ({
        pagina,
        posizione,
        pertinenza: pertinenzaRicerca(cercato, [pagina.title, pagina.category, pagina.description]),
      }))
      .filter((voce): voce is { pagina: SearchItem; posizione: number; pertinenza: number } => voce.pertinenza !== null)
      .sort((a, b) => a.pertinenza - b.pertinenza || a.posizione - b.posizione)
      .map(({ pagina }) => pagina);
  }, [testo, quickSearchSettings]);

  // I gruppi nell'ordine in cui si vedono: prima le pagine, poi i contenuti del server
  const gruppi: GruppoVoci[] = useMemo(() => {
    if (!testo) return [];
    const elenco: GruppoVoci[] = [];
    if (pagineTrovate.length > 0) {
      elenco.push({
        chiave: "pagine",
        intestazione: "Pagine",
        voci: pagineTrovate.slice(0, RISULTATI_PER_GRUPPO_RICERCA_VELOCE).map(voceDaPagina),
        totale: pagineTrovate.length,
      });
    }
    const risposta = mostraServer ? ricerca.data : undefined;
    if (risposta) {
      for (const gruppo of GRUPPI_RICERCA_VELOCE) {
        const { risultati, totale } = risposta.gruppi[gruppo];
        if (risultati.length === 0) continue;
        elenco.push({
          chiave: gruppo,
          intestazione: INTESTAZIONE_GRUPPO[gruppo],
          voci: risultati.map((risultato) => voceDaRisultato(gruppo, risultato)),
          totale,
        });
      }
    }
    return elenco;
  }, [testo, pagineTrovate, mostraServer, ricerca.data]);

  // -------------------- helpers ------------------------------------------
  const addToRecentPages = useCallback((voce: VoceRicerca) => {
    setRecentPages((prev) => [voce, ...prev.filter((p) => p.percorso !== voce.percorso)].slice(0, 3));
  }, []);

  const { primarySuggestions, extraSuggestions } = useMemo(() => {
    if (!quickSearchSettings || quickSearchSettings.length === 0) {
      return {
        primarySuggestions: FALLBACK_PRIMARY_SUGGESTIONS,
        extraSuggestions: FALLBACK_EXTRA_SUGGESTIONS,
      };
    }

    const categoryMap = new Map<string, { term: string; icon: string; count: number }>();

    quickSearchSettings.forEach((item) => {
      const rawCategory = item.category?.trim();
      if (!rawCategory) return;

      const key = rawCategory.toLowerCase();
      const existing = categoryMap.get(key);

      if (existing) {
        existing.count += 1;
        return;
      }

      categoryMap.set(key, {
        term: key,
        icon: item.icon || "Search",
        count: 1,
      });
    });

    const dynamicSuggestions: SuggestionItem[] = Array.from(categoryMap.values())
      .sort((a, b) => b.count - a.count)
      .map(({ term, icon }) => ({ term, icon }));

    const primary = dynamicSuggestions.slice(0, 6);
    const extra = dynamicSuggestions.slice(6, 9);
    const used = new Set(dynamicSuggestions.map((s) => s.term));

    const fillSuggestions = (
      target: SuggestionItem[],
      fallback: SuggestionItem[],
      max: number
    ) => {
      for (const item of fallback) {
        if (target.length >= max) break;
        if (used.has(item.term)) continue;
        target.push(item);
        used.add(item.term);
      }
    };

    fillSuggestions(primary, FALLBACK_PRIMARY_SUGGESTIONS, 6);
    fillSuggestions(extra, FALLBACK_EXTRA_SUGGESTIONS, 3);

    return {
      primarySuggestions: primary,
      extraSuggestions: extra,
    };
  }, [quickSearchSettings]);

  // array **lineare** nell'ordine effettivamente renderizzato: le frecce scorrono tutti i gruppi
  const displayItems: VoceRicerca[] = useMemo(() => {
    if (!testo) return recentPages;
    return gruppi.flatMap((gruppo) => gruppo.voci);
  }, [testo, gruppi, recentPages]);

  // ------------------- scroll handling -----------------------------------
  const scrollToSelectedItem = useCallback((index: number) => {
    if (!scrollContainerRef.current || index < 0) return;
    const node = scrollContainerRef.current.querySelector<HTMLElement>(
      `[data-item-index="${index}"]`
    );
    node?.scrollIntoView?.({ block: "nearest" });
  }, []);

  useEffect(() => scrollToSelectedItem(selectedIndex), [selectedIndex, scrollToSelectedItem]);

  // ------------------- helpers UI ----------------------------------------
  const handleItemClick = useCallback(
    (voce: VoceRicerca) => {
      if (siApreInNuovaScheda(voce.percorso)) window.open(voce.percorso, "_blank", "noopener");
      else navigate(voce.percorso);
      setQuickSearch(false);
      setSearch("");
      setSelectedIndex(-1);
      addToRecentPages(voce);
    },
    [navigate, setQuickSearch, addToRecentPages]
  );

  // ------------------- keyboard handler ----------------------------------
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const maxIndex = displayItems.length - 1;
      const debounce = (fn: () => void) => {
        if (keyTimeoutRef.current) return; // ancora in debounce
        fn();
        keyTimeoutRef.current = setTimeout(() => (keyTimeoutRef.current = null), 80);
      };

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          if (maxIndex < 0) break;
          debounce(() => setSelectedIndex((prev) => (prev >= maxIndex ? 0 : prev + 1)));
          break;
        case "ArrowUp":
          e.preventDefault();
          if (maxIndex < 0) break;
          debounce(() => setSelectedIndex((prev) => (prev <= 0 ? maxIndex : prev - 1)));
          break;
        case "Enter":
          if (selectedIndex >= 0 && selectedIndex < displayItems.length) {
            e.preventDefault();
            handleItemClick(displayItems[selectedIndex]);
          }
          break;
        case "Escape":
          setQuickSearch(false);
          inputRef.current?.blur();
          break;
      }
    },
    [displayItems, selectedIndex, setQuickSearch, handleItemClick]
  );

  // reset selezione quando cambia sorgente
  useEffect(() => setSelectedIndex(-1), [search, recentPages]);

  // ------------------- hotkeys globali -----------------------------------
  // Ctrl K (Cmd K sul Mac) apre la ricerca anche mentre si scrive in un campo, e il browser non fa la sua
  // azione (in Chrome Ctrl K porta alla barra degli indirizzi). Un editor che usa gia' Ctrl K (per
  // esempio per i link) e lo blocca se lo tiene. Esc la chiude solo quando e' aperta: lo gestisce il Dialog.
  useHotkeys(["ctrl+k", "meta+k"], () => setQuickSearch(true), {
    enableOnFormTags: true,
    enableOnContentEditable: true,
    ignoreEventWhen: (evento) => evento.defaultPrevented,
    preventDefault: true,
  });

  // "/" apre la ricerca solo fuori dai campi di testo, dove resta un carattere da scrivere. Sulla tastiera
  // italiana "/" e' Maiusc 7: le maiuscole non contano, Ctrl, Cmd e Alt si'.
  useHotkeys("/", () => setQuickSearch(true), {
    enabled: !quickSearch,
    ignoreModifiers: true,
    ignoreEventWhen: (evento) => evento.ctrlKey || evento.metaKey || evento.altKey,
    preventDefault: true,
  });

  const etichettaScorciatoia = etichettaScorciatoiaRicerca();

  const senzaRisultati = Boolean(testo) && gruppi.length === 0 && !caricamento && !erroreRicerca;

  // ------------------- render --------------------------------------------
  return (
    <>
      <Transition appear show={quickSearch} as={Fragment}>
        <HeadlessDialog
          as="div"
          className="relative z-[60] overflow-visible"
          onClose={() => {
            setQuickSearch(false);
            inputRef.current?.blur();
          }}
        >
          {/* backdrop */}
          <TransitionChild
            as={Fragment}
            enter="ease-in-out duration-50"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in-out duration-100"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-gradient-to-b from-theme-1/50 via-theme-2/50 to-black/50 backdrop-blur-sm" />
          </TransitionChild>

          {/* dialog */}
          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex justify-center my-2 sm:mt-40">
              <TransitionChild
                as={Fragment}
                enter="ease-in-out duration-50"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in-out duration-100"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <DialogPanel className="sm:w-[700px] lg:w-[850px] w-[98%] relative mx-auto transition-transform">
                  {/* input search */}
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 flex items-center justify-center w-12">
                      <Lucide icon="Search" className="w-5 h-5 -mr-1.5 text-slate-500 stroke-[1]" />
                    </div>
                    {/* data-autofocus: il Dialog mette qui il focus appena si apre */}
                    <FormInput
                      ref={inputRef}
                      data-autofocus
                      className="pl-12 pr-14 py-3.5 text-base rounded-card focus:ring-0 border-0 shadow-overlay"
                      type="text"
                      aria-label="Ricerca veloce"
                      placeholder="Ricerca rapida..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={handleKeyDown}
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center w-14">
                      <div className="px-2 py-1 mr-auto text-xs border rounded-control bg-slate-100 text-slate-500/80">ESC</div>
                    </div>
                  </div>

                  {/* risultati */}
                  <div
                    ref={scrollContainerRef}
                    className="relative z-10 pb-1 mt-1 bg-white rounded-card shadow-overlay max-h-[468px] sm:max-h-[615px] overflow-y-auto"
                  >
                    {/* SEZIONE: ricerca */}
                    {testo ? (
                      senzaRisultati ? (
                        <EmptyState
                          icon="SearchX"
                          title="Nessun risultato trovato"
                          description={
                            testoLungo
                              ? `Nessun risultato trovato per "${testo}". Prova con un termine di ricerca diverso o controlla l'ortografia.`
                              : `Nessuna pagina trovata per "${testo}". Scrivi almeno ${LUNGHEZZA_MINIMA_RICERCA_VELOCE} caratteri per cercare anche promozioni, kit, ordini di stampa, volantini e punti vendita.`
                          }
                        />
                      ) : (
                        <div className="p-4">
                          {(() => {
                            let runningIndex = -1;
                            return gruppi.map((gruppo) => (
                              <section key={gruppo.chiave} className="mb-6 last:mb-0">
                                {/* intestazione del gruppo */}
                                <h3 className="title-eyebrow mb-3">{gruppo.intestazione}</h3>

                                {/* voci */}
                                <div className="space-y-1">
                                  {gruppo.voci.map((voce) => {
                                    runningIndex += 1;
                                    const isSelected = runningIndex === selectedIndex;
                                    return (
                                      <Button
                                        key={voce.chiave}
                                        data-item-index={runningIndex}
                                        aria-current={isSelected ? "true" : undefined}
                                        onClick={() => handleItemClick(voce)}
                                        className={`flex w-full items-center justify-start gap-3 border-transparent p-3 text-left font-normal ${
                                          isSelected ? "bg-slate-100" : "hover:bg-slate-100 focus:bg-slate-100"
                                        }`}
                                      >
                                        <span className="flex items-center justify-center flex-none w-8 h-8 rounded-control bg-slate-100">
                                          <Lucide
                                            icon={voce.icona}
                                            aria-hidden="true"
                                            className={`w-4 h-4 stroke-[1.3] ${getIconColorClass(voce.coloreIcona)}`}
                                          />
                                        </span>
                                        <span className="flex-1 min-w-0">
                                          <span className="block truncate font-medium text-slate-900">{voce.titolo}</span>
                                          {(voce.codice || voce.descrizione) && (
                                            <span className="block truncate text-sm text-slate-500">
                                              {voce.codice && <span className="font-mono text-xs">{voce.codice}</span>}
                                              {voce.codice && voce.descrizione ? ", " : null}
                                              {voce.descrizione}
                                            </span>
                                          )}
                                        </span>
                                      </Button>
                                    );
                                  })}
                                </div>

                                {/* oltre i risultati mostrati: solo testo, non un link */}
                                {gruppo.totale > gruppo.voci.length && (
                                  <p className="px-3 mt-2 text-xs text-slate-500">e altri {gruppo.totale - gruppo.voci.length}</p>
                                )}
                              </section>
                            ));
                          })()}

                          {caricamento && (
                            <div className="px-3 py-2">
                              <Spinner size="sm" mostraEtichetta etichetta="Caricamento..." />
                            </div>
                          )}

                          {erroreRicerca && (
                            <Alert variant="soft-danger" icona="CircleAlert" titolo="Ricerca non riuscita" className="mt-3">
                              {erroreRicerca.message || "Il server non ha risposto. Riprova tra poco."}
                            </Alert>
                          )}
                        </div>
                      )
                    ) : (
                      /* SEZIONE: suggerimenti + recenti */
                      <div>
                        {/* suggerimenti (chip) */}
                        <div className="px-5 py-4">
                          <div className="flex items-center">
                            <div className="text-xs uppercase text-slate-500">Inizia la tua ricerca qui...</div>
                          </div>
                          <div className="flex flex-wrap gap-2 mt-3.5">
                            {primarySuggestions.map(({ term, icon }) => (
                              <Button
                                key={term}
                                variant="outline-secondary"
                                size="xs"
                                rounded
                                onClick={() => setSearch(term)}
                                className="gap-x-1.5 px-3"
                              >
                                <Lucide icon={icon} aria-hidden="true" className="w-4 h-4 stroke-[1.3]" />
                                {formatSuggestionLabel(term)}
                              </Button>
                            ))}
                            {extraSuggestions.length > 0 && (
                              <Menu className="z-50">
                                <Menu.Button as={Button} variant="outline-secondary" size="xs" rounded className="gap-x-1.5 px-3">
                                  Altro
                                  <Lucide icon="ChevronDown" aria-hidden="true" className="w-4 h-4 stroke-[1.3] -ml-0.5" />
                                </Menu.Button>
                                <Menu.Items className="w-52">
                                  {extraSuggestions.map(({ term, icon }) => (
                                    <Menu.Item key={term} onClick={() => setSearch(term)}>
                                      <Lucide icon={icon} aria-hidden="true" className="w-4 h-4 mr-2" />
                                      {formatSuggestionLabel(term)}
                                    </Menu.Item>
                                  ))}
                                </Menu.Items>
                              </Menu>
                            )}
                          </div>
                        </div>

                        {/* recenti */}
                        {recentPages.length > 0 && (
                          <div className="px-5 py-4 border-t border-dashed">
                            <div className="flex items-center">
                              <div className="text-xs uppercase text-slate-500">Aperti di recente</div>
                            </div>
                            <div className="flex flex-col gap-1 mt-3.5">
                              {recentPages.map((voce, index) => {
                                const isSelected = index === selectedIndex;
                                return (
                                  <Button
                                    key={voce.chiave}
                                    data-item-index={index}
                                    aria-current={isSelected ? "true" : undefined}
                                    onClick={() => handleItemClick(voce)}
                                    className={`flex w-full items-center justify-start gap-2 border-transparent p-2 text-left font-normal ${
                                      isSelected ? "bg-slate-100" : "hover:bg-slate-100"
                                    }`}
                                  >
                                    <Lucide icon={voce.icona} aria-hidden="true" className={`w-4 h-4 flex-none ${getIconColorClass(voce.coloreIcona)}`} />
                                    <span className="truncate">{voce.titolo}</span>
                                  </Button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* tips */}
                        <div className="px-5 py-4 border-t border-dashed">
                          <div className="flex items-center">
                            <div className="text-xs uppercase text-slate-500">Suggerimenti</div>
                          </div>
                          <div className="flex flex-col gap-1 mt-3.5 text-sm text-slate-600">
                            <div>Usa {etichettaScorciatoia}, o / fuori dai campi di testo, per aprire rapidamente la ricerca</div>
                            <div>Cerca pagine, promozioni, kit in lavorazione, ordini di stampa, volantini e punti vendita</div>
                            <div>Maiuscole e accenti non contano: "forli" trova anche Forlì</div>
                            <div>Premi Esc per chiudere</div>
                            <div>Usa le frecce su e giù per navigare e Invio per selezionare</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </DialogPanel>
              </TransitionChild>
            </div>
          </div>
        </HeadlessDialog>
      </Transition>
    </>
  );
}

export default Main;
