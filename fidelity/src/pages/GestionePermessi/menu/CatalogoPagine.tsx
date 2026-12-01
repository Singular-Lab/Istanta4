import CampoRicerca from '@/components/Base/CampoRicerca';
import IconButton from '@/components/Base/IconButton';
import Lucide from '@/components/Base/Lucide';
import Sezione from '@/components/Base/Sezione';
import StatusBadge from '@/components/Base/StatusBadge';
import TestoTroncato from '@/components/Base/TestoTroncato';
import EmptyState from '@/components/EmptyState';
import { twMerge } from '@/utils/twMerge';
import { useState } from 'react';
import { useDrag } from 'react-dnd';
import { normalizzaPercorso } from '../../../../lib/accessi/pagine';
import { SEZIONI, titoloSezione, type SezionePagina } from '../../../../lib/accessi/sezioni';
import { PAGINE_CATALOGO, TRASCINA_PAGINA, type PaginaCatalogo, type PaginaTrascinata } from './modelloMenu';

interface PaginaDelCatalogoProps {
  pagina: PaginaCatalogo;
  /** Aree del menu in cui la pagina c'è già. */
  aree: readonly SezionePagina[];
  senzaPermesso: boolean;
  onAggiungi: (percorso: string) => void;
}

/**
 * Una pagina del catalogo: si trascina in qualunque area della struttura, anche se è già nel menu,
 * o si aggiunge col + in fondo alla sua area predefinita, se lì non c'è ancora.
 */
function PaginaDelCatalogo({ pagina, aree, senzaPermesso, onAggiungi }: PaginaDelCatalogoProps) {
  const [{ trascinata }, trascina] = useDrag<PaginaTrascinata, unknown, { trascinata: boolean }>(
    () => ({
      type: TRASCINA_PAGINA,
      item: { percorso: pagina.percorso, sezione: pagina.sezione },
      collect: (monitor) => ({ trascinata: monitor.isDragging() }),
    }),
    [pagina.percorso, pagina.sezione]
  );
  // "Usata": già nella sua area predefinita, dove la porterebbe il +
  const usata = aree.includes(pagina.sezione);
  const doveSta = aree.map(titoloSezione).join(' · ');

  return (
    <li
      ref={(nodo) => {
        trascina(nodo);
      }}
      title={pagina.percorso}
      className={twMerge(
        'group flex min-h-[34px] items-center gap-2.5 rounded-control px-2 py-1.5 text-sm text-slate-900 dark:text-slate-200',
        usata ? 'cursor-grab text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-darkmode-400' : 'cursor-grab hover:bg-slate-100 dark:hover:bg-darkmode-400',
        trascinata && 'opacity-40'
      )}
    >
      <Lucide
        icon={pagina.icona}
        aria-hidden="true"
        className={twMerge('h-4 w-4 flex-none text-primary', usata ? 'opacity-35' : 'opacity-70')}
      />
      <TestoTroncato testo={pagina.titolo} className="flex-1" />
      {aree.length > 0 ? (
        <span
          title={`Già nel menu: ${doveSta}`}
          className="max-w-[9rem] flex-none truncate rounded-full bg-slate-100 px-2 py-px text-3xs font-semibold text-slate-500 dark:bg-darkmode-400 dark:text-slate-300"
        >
          <span className="sr-only">Nel menu: </span>
          {doveSta}
        </span>
      ) : (
        senzaPermesso && (
          <span title="Il ruolo non ha il permesso di aprirla" className="inline-flex flex-none">
            <StatusBadge tono="warning" icon="Lock" etichetta="Senza permesso" />
          </span>
        )
      )}
      {!usata && (
        <IconButton
          icona="Plus"
          etichetta={`Aggiungi ${pagina.titolo} al menu`}
          misura="sm"
          onClick={() => onAggiungi(pagina.percorso)}
          // Compare al passaggio sulla riga e al focus da tastiera
          className="text-primary opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [&:hover:not(:disabled)]:bg-primary/10 [&:hover:not(:disabled)]:text-primary"
        />
      )}
    </li>
  );
}

interface CatalogoPagineProps {
  /** Per ogni pagina nel menu (percorso normalizzato), le aree in cui compare. */
  areeUsate: ReadonlyMap<string, readonly SezionePagina[]>;
  puoAprire: (percorso: string) => boolean;
  onAggiungi: (percorso: string) => void;
}

/** Colonna "Pagine": le pagine che si possono mettere nel menu, per area predefinita, con la ricerca. */
export default function CatalogoPagine({ areeUsate, puoAprire, onAggiungi }: CatalogoPagineProps) {
  const [cerca, setCerca] = useState('');
  const testo = cerca.trim().toLowerCase();
  const aree = SEZIONI.map((sezione) => ({
    ...sezione,
    pagine: PAGINE_CATALOGO.filter(
      (p) =>
        p.sezione === sezione.sezione &&
        (!testo || p.titolo.toLowerCase().includes(testo) || p.percorso.toLowerCase().includes(testo))
    ),
  })).filter((area) => area.pagine.length > 0);

  return (
    <Sezione compatta titolo="Pagine" descrizione="Trascinale in qualunque area o premi +" className="min-w-0">
      <CampoRicerca
        etichetta="Cerca una pagina"
        placeholder="Cerca una pagina"
        value={cerca}
        onChange={setCerca}
        className="mb-2 sm:w-full"
      />
      <div className="-mx-2 max-h-[560px] overflow-y-auto px-0.5 pb-1">
        {aree.length === 0 ? (
          <EmptyState compatta icon="SearchX" title="Nessuna pagina trovata" description={`Nessuna pagina con «${cerca.trim()}».`} />
        ) : (
          aree.map((area) => (
            <div key={area.sezione}>
              <h3 className="flex items-center gap-2 px-2 pb-1.5 pt-3 text-2xs font-semibold uppercase tracking-wider text-slate-500">
                <Lucide icon={area.icona} aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                {area.titolo}
              </h3>
              <ul aria-label={`Pagine di ${area.titolo}`}>
                {area.pagine.map((pagina) => (
                  <PaginaDelCatalogo
                    key={pagina.percorso}
                    pagina={pagina}
                    aree={areeUsate.get(normalizzaPercorso(pagina.percorso)) ?? []}
                    senzaPermesso={!puoAprire(pagina.percorso)}
                    onAggiungi={onAggiungi}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Sezione>
  );
}
