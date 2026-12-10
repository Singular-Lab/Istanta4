import type { Pagina } from './apiQuery';

/**
 * La pagina HTML dimostrativa di un dato delle API (spec fidelity/api-per-gdo, "Interfaccia dimostrativa a
 * richiesta"): chi chiama la chiede con interfaccia=true e riceve, al posto del JSON, la stessa risposta da
 * guardare. Qui c'è quello che è comune a ogni dato: la struttura della pagina, gli stili, la politica di
 * sicurezza e i formati italiani. Il contenuto lo scrive il dato (DatoApi.interfaccia).
 *
 * La pagina è autonoma: stili e grafici stanno dentro, le foto sono in base64, niente script e niente risorse
 * esterne. Ogni testo che viene dai dati passa da `esc`.
 */

/** La risposta che la pagina mostra: le righe della pagina come escono nel JSON, con quello che serve a descriverle. */
export interface RispostaInterfaccia extends Pagina<Record<string, unknown>> {
  /** Il codice del dato (storia_referenza). */
  dato: string;
  /** I parametri della chiamata come li ha mandati chi chiama: dicono cosa si sta guardando. */
  parametri: Readonly<Record<string, unknown>>;
  aggiornato_il: string;
  /** Chiamata con una chiave di prova: i dati sono d'esempio. */
  prova: boolean;
}

/**
 * La politica di sicurezza della risposta HTML: niente script, niente risorse esterne, solo gli stili della
 * pagina e le immagini in base64. `sandbox` la isola anche se qualcuno la apre direttamente.
 */
export const CSP_INTERFACCIA = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox";

/** La stessa politica dentro la pagina, per quando la si apre fuori dalla risposta (salvata, o in un iframe srcdoc). */
const CSP_NELLA_PAGINA = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

const CARATTERI_HTML: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Un valore come testo HTML sicuro, anche dentro un attributo; null e undefined diventano vuoti. */
export const esc = (v: unknown): string => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, c => CARATTERI_HTML[c]));

const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const DECIMALE = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const MOMENTO = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

/** 2,05 €; null se non è un numero. */
export const euro = (v: unknown): string | null => (typeof v === 'number' && Number.isFinite(v) ? EURO.format(v) : null);

/** 31,5 %; null se non è un numero. */
export const percento = (v: unknown): string | null => (typeof v === 'number' && Number.isFinite(v) ? `${DECIMALE.format(v)} %` : null);

/** Un giorno AAAA-MM-GG come GG/MM/AAAA; null se non è un giorno. */
export const dataBreve = (v: unknown): string | null => {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};

/** Un istante ISO come GG/MM/AAAA, HH:MM a Roma; il testo com'è se non è una data. */
const momento = (v: string): string => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : MOMENTO.format(d);
};

/** Solo una foto in base64 di tipo immagine entra nella pagina (come src o url() dello stile). */
export const fotoBase64 = (v: unknown): string | null =>
  typeof v === 'string' && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(v) ? v : null;

/** I colori del tema scuro: valgono con il sistema operativo scuro, o quando chi mostra la pagina sceglie il tema scuro. */
const COLORI_SCURI = 'color-scheme:dark;--sfondo:#121417;--superficie:#1a1d21;--bordo:#2d3238;--testo:#eceef1;--testo-2:#a6aeb8;--testo-3:#7b838e;--serie-1:#338ced;--serie-neutra:#6f7781;--tenue:#18283b;--tenue-testo:#8dbdf2;--avviso:#f2c46b;--avviso-sfondo:#2e2512';

/**
 * Il tema della pagina. Chiamata direttamente, segue il sistema operativo di chi la apre. Chi la mostra dentro
 * un'altra interfaccia (la prova di Fidelity) sceglie il tema con `data-tema="chiaro"` o `"scuro"` su <html>:
 * vince sul sistema operativo, senza script.
 */
const ATTRIBUTO_TEMA = 'data-tema';

const STILE_BASE = `
:root{color-scheme:light;--sfondo:#f5f6f8;--superficie:#ffffff;--bordo:#e2e5ea;--testo:#1a1d22;--testo-2:#5a636e;--testo-3:#8b939d;--serie-1:#257de0;--serie-neutra:#8f98a3;--tenue:#eef4fc;--tenue-testo:#1b5fae;--avviso:#7a5200;--avviso-sfondo:#fff5dc}
@media (prefers-color-scheme:dark){:root:not([${ATTRIBUTO_TEMA}=chiaro]){${COLORI_SCURI}}}
:root[${ATTRIBUTO_TEMA}=scuro]{${COLORI_SCURI}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--sfondo);color:var(--testo);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
.pagina{max-width:1080px;margin:0 auto;padding:32px 24px 40px}
h1{font-size:24px;line-height:1.25;font-weight:650;margin:0}
h2{font-size:17px;line-height:1.3;font-weight:620;margin:0}
p{margin:0}
.secondario{color:var(--testo-2)}
.terziario{color:var(--testo-3)}
.numeri{font-variant-numeric:tabular-nums}
.riquadro{background:var(--superficie);border:1px solid var(--bordo);border-radius:12px;padding:20px 24px}
.avviso{background:var(--avviso-sfondo);color:var(--avviso);border-radius:10px;padding:10px 16px;margin-bottom:20px;font-weight:550}
.etichetta{display:inline-block;font-size:12px;line-height:18px;padding:0 8px;border-radius:999px;background:var(--sfondo);color:var(--testo-2);border:1px solid var(--bordo);white-space:nowrap}
.etichetta.accento{background:var(--tenue);color:var(--tenue-testo);border-color:transparent}
.piede{margin-top:28px;font-size:13px;color:var(--testo-3);display:grid;gap:4px}
code{font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--testo-2)}
`;

/** Cosa mostra la pagina e come vedere il resto: righe, pagina, momento della lettura. */
const piede = (r: RispostaInterfaccia): string => {
  const prima = r.dati.length === 0 ? 0 : (r.pagina - 1) * r.righe_per_pagina + 1;
  const ultima = r.dati.length === 0 ? 0 : prima + r.dati.length - 1;
  const righe = r.totale === 0 ? 'Nessuna riga' : `Righe ${prima}-${ultima} di ${r.totale}`;
  const altre = r.totale_pagine > 1
    ? `<p>Questa è la pagina ${r.pagina} di ${r.totale_pagine}: le altre righe si vedono con <code>pagina</code>, oppure con più righe per pagina (<code>righe_per_pagina</code>, fino a 500).</p>`
    : '';
  return `<footer class="piede">
<p>${righe}, lette il ${esc(momento(r.aggiornato_il))}.</p>
${altre}
<p>Pagina dimostrativa di Istanta Web Platform per il dato <code>${esc(r.dato)}</code>. La stessa chiamata senza <code>interfaccia=true</code> risponde con le righe in JSON.</p>
</footer>`;
};

/**
 * Il documento completo: `corpo` è il contenuto del dato, già sicuro; `stile` le sue regole in più.
 * Con una chiave di prova la pagina dice che i dati sono d'esempio.
 */
export const paginaHtml = (r: RispostaInterfaccia, p: { titolo: string; corpo: string; stile?: string }): string => `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP_NELLA_PAGINA}">
<meta name="referrer" content="no-referrer">
<title>${esc(p.titolo)}</title>
<style>${STILE_BASE}${p.stile ?? ''}</style>
</head>
<body>
<main class="pagina">
${r.prova ? '<p class="avviso">Dati d\'esempio: la chiamata usa una chiave di prova.</p>' : ''}
${p.corpo}
${piede(r)}
</main>
</body>
</html>
`;
