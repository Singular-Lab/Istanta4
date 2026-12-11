import { leggiPercorso } from "../../utils/apiQuery.js";
import { dataBreve, esc, euro, fotoBase64, paginaHtml, percento, type RispostaInterfaccia } from "../../utils/paginaInterfacciaApi.js";

/**
 * La pagina dimostrativa di storia_referenza (spec fidelity/api-per-gdo, "Interfaccia dimostrativa solo nella
 * prova"): come si è comportata nel tempo la referenza con l'EAN chiesto. In alto la referenza, con il
 * ritaglio del box dell'apparizione più recente che ne ha uno; poi i numeri della sua storia, il prezzo nel tempo
 * (un punto per ogni apparizione, alla data della sua promozione) e l'elenco delle apparizioni diviso per
 * promozione, dalla più vecchia. Ogni apparizione ha il ritaglio del suo box, i campi del catalogo della referenza
 * e del box, e i campi dell'installazione che descrivono il box stampato, quando hanno un valore.
 *
 * Legge le righe come escono nel JSON: se chi chiama ha scelto pochi campi, la pagina mostra quello che c'è.
 * Niente script: i dettagli di un punto del grafico sono nel suo titolo, e l'elenco ha tutti i valori.
 */

type Riga = Record<string, unknown>;

const testoDi = (r: Riga, percorso: string): string | null => {
  const v = leggiPercorso(r, percorso);
  return typeof v === "string" && v.trim() !== "" ? v : typeof v === "number" ? String(v) : null;
};

const numeroDi = (r: Riga, percorso: string): number | null => {
  const v = leggiPercorso(r, percorso);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

const giornoDi = (r: Riga, percorso: string): string | null => {
  const v = leggiPercorso(r, percorso);
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

const ETICHETTA_PERIODO: Readonly<Record<string, string>> = { attivi: "In corso", prossimi: "Prossima", storico: "Storico" };

/** Dalla promozione che inizia prima; poi per volantino e pagina. Senza data in fondo, nell'ordine ricevuto. */
const cronologica = (righe: readonly Riga[]): Riga[] =>
  righe
    .map((riga, i) => ({ riga, i }))
    .sort((a, b) => {
      const da = giornoDi(a.riga, "promozione.valida_dal") ?? "9999-12-31";
      const db = giornoDi(b.riga, "promozione.valida_dal") ?? "9999-12-31";
      if (da !== db) return da < db ? -1 : 1;
      const va = testoDi(a.riga, "volantino.codice") ?? "";
      const vb = testoDi(b.riga, "volantino.codice") ?? "";
      if (va !== vb) return va.localeCompare(vb, "it");
      return ((numeroDi(a.riga, "pagina") ?? 0) - (numeroDi(b.riga, "pagina") ?? 0)) || a.i - b.i;
    })
    .map(x => x.riga);

const distinti = (righe: readonly Riga[], ...percorsi: string[]): number =>
  new Set(righe.map(r => percorsi.map(p => testoDi(r, p)).find(v => v !== null)).filter(v => v !== undefined)).size;

const volte = (n: number): string => (n === 1 ? "1 volta" : `${n} volte`);

// ─── Testata ─────────────────────────────────────────────────────────────

/** L'immagine principale della testata: la classe dello stile che la porta e cosa mostra. */
interface FotoTestata {
  classe: string;
  descrizione: string;
}

const testata = (ultima: Riga | undefined, foto: FotoTestata | null, ean: string): string => {
  const nome = ultima ? testoDi(ultima, "nome") : null;
  const dettagli = ultima ? ["marca", "formato", "gusto"].map(c => testoDi(ultima, c)).filter((v): v is string => v !== null) : [];
  const linea = ultima ? testoDi(ultima, "linea.nome") : null;
  const codice = ultima ? testoDi(ultima, "codice_referenza") : null;
  return `<header class="testata">
${foto ? `<span class="foto-grande ${foto.classe}" role="img" aria-label="${esc(foto.descrizione)}"></span>` : '<div class="foto-grande vuota" aria-hidden="true"></div>'}
<div class="testata-testi">
<p class="terziario">Storia nei volantini</p>
<h1>${esc(nome ?? `EAN ${ean}`)}</h1>
${dettagli.length > 0 ? `<p class="secondario">${esc(dettagli.join(", "))}</p>` : ""}
<p class="secondario numeri">EAN ${esc(ean)}${codice ? `, codice ${esc(codice)}` : ""}${linea ? `, Private Label ${esc(linea)}` : ""}</p>
</div>
</header>`;
};

// ─── Numeri ──────────────────────────────────────────────────────────────

const casella = (titolo: string, valore: string, nota: string): string =>
  `<div class="casella"><p class="secondario">${esc(titolo)}</p><p class="valore numeri">${esc(valore)}</p><p class="terziario">${esc(nota)}</p></div>`;

const numeri = (righe: readonly Riga[]): string => {
  const volantini = distinti(righe, "volantino.id", "volantino.codice");
  const promozioni = distinti(righe, "promozione.id", "promozione.nome");
  const prezzi = righe.map(r => numeroDi(r, "prezzo")).filter((v): v is number => v !== null);
  const sconti = righe.map(r => numeroDi(r, "sconto_percentuale")).filter((v): v is number => v !== null);
  const sottocosto = righe.filter(r => leggiPercorso(r, "sottocosto") === true).length;
  const conPrezzo = [...righe].reverse().find(r => numeroDi(r, "prezzo") !== null);
  const primo = righe.map(r => giornoDi(r, "promozione.valida_dal")).find(v => v !== null) ?? null;
  const ultimo = righe.map(r => giornoDi(r, "promozione.valida_al") ?? giornoDi(r, "promozione.valida_dal")).filter((v): v is string => v !== null).sort().pop() ?? null;

  const meccaniche = new Map<string, number>();
  for (const r of righe) {
    const m = testoDi(r, "meccanica");
    if (m) meccaniche.set(m, (meccaniche.get(m) ?? 0) + 1);
  }
  const elencoMeccaniche = [...meccaniche].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "it"));

  const ultimoPrezzo = conPrezzo ? euro(numeroDi(conPrezzo, "prezzo")) : null;
  const notaUltimo = conPrezzo ? [testoDi(conPrezzo, "promozione.nome"), dataBreve(giornoDi(conPrezzo, "promozione.valida_dal")) ? `dal ${dataBreve(giornoDi(conPrezzo, "promozione.valida_dal"))}` : null].filter(Boolean).join(", ") : "";
  const minimo = prezzi.length > 0 ? euro(Math.min(...prezzi)) : null;
  const massimo = prezzi.length > 0 ? euro(Math.max(...prezzi)) : null;
  const medio = sconti.length > 0 ? percento(sconti.reduce((a, b) => a + b, 0) / sconti.length) : null;

  return `<section class="numeri-storia" aria-label="I numeri della storia">
<div class="caselle">
${casella("Apparizioni", String(righe.length), `in ${volantini === 1 ? "1 volantino" : `${volantini} volantini`} di ${promozioni === 1 ? "1 promozione" : `${promozioni} promozioni`}`)}
${casella("Prezzo più recente", ultimoPrezzo ?? "Nessun prezzo", notaUltimo)}
${casella("Prezzo più basso e più alto", minimo && massimo ? (minimo === massimo ? minimo : `${minimo} - ${massimo}`) : "Nessun prezzo", prezzi.length > 0 ? `su ${volte(prezzi.length)} con il prezzo` : "")}
${casella("Sconto medio", medio ?? "Nessuno sconto", sottocosto > 0 ? `in sottocosto ${volte(sottocosto)}` : "mai in sottocosto")}
</div>
<p class="secondario riepilogo">${primo ? `Dal ${esc(dataBreve(primo))}${ultimo ? ` al ${esc(dataBreve(ultimo))}` : ""}.` : ""}${elencoMeccaniche.length > 0 ? ` Meccaniche: ${elencoMeccaniche.map(([m, n]) => `${esc(m)} ${esc(volte(n))}`).join(", ")}.` : ""}</p>
</section>`;
};

// ─── Grafico del prezzo nel tempo ────────────────────────────────────────

const GIORNO_MS = 86_400_000;
const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const L = 960;
const H = 300;
const MARGINE = { sinistra: 64, destra: 20, alto: 16, basso: 36 };

const ms = (giorno: string): number => Date.parse(`${giorno}T00:00:00Z`);

/** Passo "tondo" dei prezzi per circa cinque righe della griglia. */
const passoPrezzi = (ampiezza: number): number => {
  const grezzo = ampiezza / 5;
  const potenza = 10 ** Math.floor(Math.log10(grezzo));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * potenza).find(p => p >= grezzo);
  return passo ?? 10 * potenza;
};

/** Le tacche dei mesi fra due istanti: al più otto, ogni 1, 2, 3, 6 o 12 mesi. */
const tacchePerMese = (da: number, a: number): { x: number; testo: string }[] => {
  const inizio = new Date(da);
  const fine = new Date(a);
  const mesi = (fine.getUTCFullYear() - inizio.getUTCFullYear()) * 12 + fine.getUTCMonth() - inizio.getUTCMonth() + 1;
  const passo = [1, 2, 3, 6, 12].find(p => mesi / p <= 8) ?? 12;
  // Il primo mese che comincia dentro l'intervallo, contato da gennaio dell'anno 0 e allineato al passo
  let indice = inizio.getUTCFullYear() * 12 + inizio.getUTCMonth();
  if (Date.UTC(inizio.getUTCFullYear(), inizio.getUTCMonth(), 1) < da) indice++;
  while (indice % passo !== 0) indice++;
  const tacche: { x: number; testo: string }[] = [];
  for (let t = Date.UTC(Math.floor(indice / 12), indice % 12, 1); t <= a; indice += passo, t = Date.UTC(Math.floor(indice / 12), indice % 12, 1)) {
    tacche.push({ x: t, testo: `${MESI[indice % 12]} ${Math.floor(indice / 12)}` });
  }
  return tacche;
};

const dettaglioPunto = (r: Riga): string => {
  const promo = [testoDi(r, "promozione.nome"), [dataBreve(giornoDi(r, "promozione.valida_dal")), dataBreve(giornoDi(r, "promozione.valida_al"))].filter(Boolean).join(" - ")].filter(Boolean).join(", ");
  const volantino = [testoDi(r, "volantino.nome"), numeroDi(r, "pagina") !== null ? `pagina ${numeroDi(r, "pagina")}` : null].filter(Boolean).join(", ");
  const prezzi = [
    euro(numeroDi(r, "prezzo")) ? `Prezzo ${euro(numeroDi(r, "prezzo"))}` : null,
    euro(numeroDi(r, "prezzo_barrato")) ? `barrato ${euro(numeroDi(r, "prezzo_barrato"))}` : null,
    percento(numeroDi(r, "sconto_percentuale")) ? `sconto ${percento(numeroDi(r, "sconto_percentuale"))}` : null,
  ].filter(Boolean).join(", ");
  const meccanica = testoDi(r, "meccanica");
  return [promo, volantino, prezzi, meccanica ? `Meccanica ${meccanica}` : null, leggiPercorso(r, "sottocosto") === true ? "Sottocosto" : null].filter(Boolean).join("\n");
};

const grafico = (righe: readonly Riga[]): string => {
  const punti = righe.filter(r => numeroDi(r, "prezzo") !== null && giornoDi(r, "promozione.valida_dal") !== null);
  const fuori = righe.length - punti.length;
  const nota = fuori > 0 ? `<p class="terziario nota-grafico">${fuori === 1 ? "Un'apparizione senza prezzo o senza date non è nel grafico" : `${fuori} apparizioni senza prezzo o senza date non sono nel grafico`}: la trovi nell'elenco.</p>` : "";
  if (punti.length === 0) {
    return `<section class="riquadro"><h2>Prezzo nel tempo</h2><p class="secondario vuoto">Nessuna apparizione ha un prezzo e le date della promozione.</p></section>`;
  }

  // Asse del tempo: dalla prima data di inizio all'ultima di fine, con un po' di margine
  const inizi = punti.map(r => ms(giornoDi(r, "promozione.valida_dal")!));
  const fini = punti.map(r => ms(giornoDi(r, "promozione.valida_al") ?? giornoDi(r, "promozione.valida_dal")!));
  let t0 = Math.min(...inizi);
  let t1 = Math.max(...fini, ...inizi);
  if (t1 - t0 < 30 * GIORNO_MS) {
    const centro = (t0 + t1) / 2;
    t0 = centro - 15 * GIORNO_MS;
    t1 = centro + 15 * GIORNO_MS;
  }
  const bordo = (t1 - t0) * 0.03;
  t0 -= bordo;
  t1 += bordo;

  // Asse dei prezzi: prezzo e prezzo barrato, su righe tonde
  const valori = punti.flatMap(r => [numeroDi(r, "prezzo"), numeroDi(r, "prezzo_barrato")]).filter((v): v is number => v !== null);
  const minimo = Math.min(...valori);
  const massimo = Math.max(...valori);
  const passo = passoPrezzi(Math.max(massimo - minimo, 0.5));
  // Un valore sulla riga più bassa o più alta avrebbe il punto sul bordo: una riga di margine
  const sotto = Math.floor(minimo / passo + 1e-9) * passo;
  const sopra = Math.ceil(massimo / passo - 1e-9) * passo;
  const y0 = Math.max(0, Math.abs(sotto - minimo) < 1e-9 ? sotto - passo : sotto);
  const y1 = Math.abs(sopra - massimo) < 1e-9 ? sopra + passo : sopra;
  const righeGriglia = Math.round((y1 - y0) / passo);

  const larghezza = L - MARGINE.sinistra - MARGINE.destra;
  const altezza = H - MARGINE.alto - MARGINE.basso;
  const x = (t: number) => MARGINE.sinistra + ((t - t0) / (t1 - t0)) * larghezza;
  const y = (v: number) => MARGINE.alto + (1 - (v - y0) / (y1 - y0)) * altezza;
  const f = (n: number) => n.toFixed(1);

  const griglia: string[] = [];
  for (let i = 0; i <= righeGriglia; i++) {
    const v = y0 + i * passo;
    griglia.push(`<line class="griglia" x1="${MARGINE.sinistra}" x2="${L - MARGINE.destra}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="asse" x="${MARGINE.sinistra - 10}" y="${f(y(v) + 4)}" text-anchor="end">${esc(euro(Math.round(v * 100) / 100))}</text>`);
  }
  const mesi = tacchePerMese(t0, t1).map(t =>
    `<line class="tacca" x1="${f(x(t.x))}" x2="${f(x(t.x))}" y1="${H - MARGINE.basso}" y2="${H - MARGINE.basso + 5}"/><text class="asse" x="${f(x(t.x))}" y="${H - MARGINE.basso + 20}" text-anchor="middle">${esc(t.testo)}</text>`);

  const segni = punti.map(r => {
    const dal = ms(giornoDi(r, "promozione.valida_dal")!);
    const al = ms(giornoDi(r, "promozione.valida_al") ?? giornoDi(r, "promozione.valida_dal")!);
    const prezzo = numeroDi(r, "prezzo")!;
    const barrato = numeroDi(r, "prezzo_barrato");
    const px = x(dal);
    const py = y(prezzo);
    const conBarrato = barrato !== null && barrato !== prezzo
      ? `<line class="sconto" x1="${f(px)}" x2="${f(px)}" y1="${f(y(barrato))}" y2="${f(py)}"/><circle class="barrato" cx="${f(px)}" cy="${f(y(barrato))}" r="4"/>`
      : "";
    return [
      `<g class="punto"><title>${esc(dettaglioPunto(r))}</title>`,
      `<line class="validita" x1="${f(px)}" x2="${f(Math.max(x(al), px))}" y1="${f(py)}" y2="${f(py)}"/>`,
      conBarrato,
      `<circle class="prezzo" cx="${f(px)}" cy="${f(py)}" r="5"/>`,
      `<circle class="bersaglio" cx="${f(px)}" cy="${f(py)}" r="12"/></g>`,
    ].join("");
  });

  // L'andamento: una linea sottile per il prezzo medio di ogni data di inizio, dietro ai punti
  const perData = new Map<number, number[]>();
  for (const r of punti) {
    const t = ms(giornoDi(r, "promozione.valida_dal")!);
    perData.set(t, [...(perData.get(t) ?? []), numeroDi(r, "prezzo")!]);
  }
  const andamento = perData.size > 1
    ? `<polyline class="andamento" points="${[...perData].sort((a, b) => a[0] - b[0]).map(([t, prezzi]) => `${f(x(t))},${f(y(prezzi.reduce((a, b) => a + b, 0) / prezzi.length))}`).join(" ")}"/>`
    : "";

  const descrizione = `Prezzo nel tempo: ${punti.length} apparizioni dal ${dataBreve(giornoDi(punti[0], "promozione.valida_dal"))}, prezzi fra ${euro(Math.min(...punti.map(r => numeroDi(r, "prezzo")!)))} e ${euro(Math.max(...punti.map(r => numeroDi(r, "prezzo")!)))}.`;
  const conBarrati = punti.some(r => numeroDi(r, "prezzo_barrato") !== null);
  return `<section class="riquadro">
<div class="intestazione-grafico">
<h2>Prezzo nel tempo</h2>
<ul class="legenda">
<li><svg width="14" height="14" aria-hidden="true"><circle class="prezzo" cx="7" cy="7" r="5"/></svg>Prezzo nel volantino</li>
${conBarrati ? '<li><svg width="14" height="14" aria-hidden="true"><circle class="barrato" cx="7" cy="7" r="4"/></svg>Prezzo barrato</li>' : ""}
<li><svg width="22" height="14" aria-hidden="true"><line class="validita" x1="3" x2="19" y1="7" y2="7"/></svg>Validità della promozione</li>
</ul>
</div>
<svg class="grafico" viewBox="0 0 ${L} ${H}" role="img" aria-label="${esc(descrizione)}">
${griglia.join("\n")}
<line class="asse-x" x1="${MARGINE.sinistra}" x2="${L - MARGINE.destra}" y1="${H - MARGINE.basso}" y2="${H - MARGINE.basso}"/>
${mesi.join("\n")}
${andamento}
${segni.join("\n")}
</svg>
<p class="terziario nota-grafico">Ogni punto è un'apparizione, alla data di inizio della sua promozione${andamento ? "; la linea segue il prezzo medio di ogni data" : ""}. Passa sopra un punto per i dettagli.</p>
${nota}
</section>`;
};

// ─── Elenco delle apparizioni ────────────────────────────────────────────

/** Un dato da mostrare: etichetta e valore già scritto; senza valore non compare. */
type Voce = readonly [etichetta: string, valore: string | null];

const NUMERO_SCRITTO = /^-?\d+(?:[.,]\d+)?$/;
const DECIMALI = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 });

/** Un numero dell'installazione, scritto come numero o come testo con la virgola o il punto. */
const numeroLibero = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && NUMERO_SCRITTO.test(v.trim())) return Number(v.trim().replace(",", "."));
  return null;
};

/** Un campo dell'installazione come testo: vuoto o a zero non conta. Gli a capo (<br>) diventano virgole. */
const liberoTesto = (r: Riga, nome: string): string | null => {
  const v = r[nome];
  if (typeof v === "number") return Number.isFinite(v) && v !== 0 ? String(v) : null;
  if (typeof v !== "string") return null;
  const t = v.replace(/<br\s*\/?>/gi, ", ").replace(/\s+/g, " ").trim();
  return t === "" || numeroLibero(t) === 0 ? null : t;
};

/** Un prezzo dell'installazione in euro; a zero non conta. */
const euroLibero = (r: Riga, nome: string): string | null => {
  const n = numeroLibero(r[nome]);
  return n !== null && n !== 0 ? euro(n) : null;
};

/** Uno sconto dell'installazione con il suo tipo (% o euro); a zero non conta. */
const scontoLibero = (r: Riga, nome: string, nomeTipo: string): string | null => {
  const n = numeroLibero(r[nome]);
  if (n === null || n === 0) return null;
  const tipo = liberoTesto(r, nomeTipo);
  if (tipo === null || tipo === "%") return percento(n);
  if (/^(€|eur|euro)$/i.test(tipo)) return euro(n);
  return `${DECIMALI.format(n)} ${tipo}`;
};

const unisci = (...valori: (string | null)[]): string | null => {
  const pieni = valori.filter((v): v is string => v !== null);
  return pieni.length > 0 ? pieni.join(", ") : null;
};

const vociReferenza = (r: Riga): Voce[] => {
  const prezzoReferenza = numeroDi(r, "prezzo_referenza");
  const diverso = prezzoReferenza !== null && prezzoReferenza !== numeroDi(r, "prezzo");
  return [
    ["Nome", testoDi(r, "nome")],
    ["Marca", testoDi(r, "marca")],
    ["Formato", testoDi(r, "formato")],
    ["Gusto", testoDi(r, "gusto")],
    ["Codice", testoDi(r, "codice_referenza")],
    ["Prezzo della referenza", diverso ? euro(prezzoReferenza) : null],
  ];
};

const vociBox = (r: Riga): Voce[] => [
  ["Prezzo al kg o al litro", testoDi(r, "prezzo_al_kg")],
  ["Punti", testoDi(r, "punti")],
  ["Meccanica", testoDi(r, "meccanica")],
  ["Reparto", testoDi(r, "reparto.nome") ?? testoDi(r, "reparto.codice")],
  ["Private Label", testoDi(r, "linea.nome")],
];

/**
 * I campi dell'installazione Conad CNO che descrivono il box stampato, come escono nel JSON (in snake_case al
 * primo livello). Restano fuori quelli che ripetono i campi del catalogo (descrizione_uno, due e quattro, reparto
 * e settore) e quelli che servono solo all'impaginazione.
 */
const vociInstallazione = (r: Riga): Voce[] => {
  const t = (nome: string) => liberoTesto(r, nome);
  const bollini = unisci(...["boll_ruolo", "boll_distintivita"].map(nome => t(nome)?.replace(/^boll_/i, "") || null));
  const tema = t("tema");
  const tipoTema = t("tipo_tema");
  const peso = numeroLibero(r.descrizione_peso);
  const gruppo = (t("codice_referenza_gruppo") ?? "").split(/[\s,;]+/).filter(Boolean);
  const codice = testoDi(r, "codice_referenza");
  const descrizione = t("descrizione_tre");
  const gusto = testoDi(r, "gusto");
  const distintivita = t("distintivita");
  const territorialita = t("territorialita");
  const scontoEffettivo = numeroLibero(r.sconto_effettivo);
  return [
    ["Combinazione", t("combinazione_assegnata")],
    ["Mastro", t("mastro")],
    ["Sezione", unisci(t("sezione"), t("sez_data"))],
    ["Tema", tema && tipoTema ? `${tema} (${tipoTema})` : tema ?? tipoTema],
    ["Ruolo", t("ruolo")],
    ["Bollini", bollini],
    ["Distintività", distintivita],
    ["Territorialità", territorialita !== distintivita ? territorialita : null],
    ["Descrizione aggiuntiva", descrizione !== null && descrizione.toLowerCase() !== gusto?.trim().toLowerCase() ? descrizione : null],
    ["Peso", peso !== null && peso !== 0 ? [DECIMALI.format(peso), t("descrizione_unita_misura")].filter(Boolean).join(" ") : null],
    ["Prezzo offerta al kg o al litro", euroLibero(r, "prezzo_offerta_kgl")],
    ["Prezzo anziché al kg o al litro", euroLibero(r, "prezzo_anziche_kgl")],
    ["Prezzo offerta all'etto", euroLibero(r, "prezzo_offerta_etto")],
    ["Sconto effettivo", scontoEffettivo !== null && scontoEffettivo !== 0 ? percento(scontoEffettivo) : null],
    ["Sconto fedeltà", scontoLibero(r, "sconto_fid", "tipo_sconto_fid")],
    ["Sconto MM", scontoLibero(r, "sconto_mm", "tipo_sconto_mm")],
    ["Prezzo del secondo pezzo", euroLibero(r, "paghi_secondo")],
    ["Referenze del gruppo", gruppo.length > 0 && !(gruppo.length === 1 && gruppo[0] === codice) ? gruppo.join(", ") : null],
    ["Nome della foto", t("nome_foto")],
    ["Note", t("note")],
  ];
};

/** Oltre questi caratteri un valore non sta in una cella della griglia dei dati e ne prende due. */
const VALORE_LUNGO = 22;

/**
 * Un gruppo di dati della scheda: una griglia di celle, l'etichetta sopra e il valore sotto, con tante colonne
 * quante ne stanno. Un valore lungo prende due celle, per non andare a capo a ogni parola.
 */
const elencoDati = (titolo: string, voci: readonly Voce[]): string => {
  const piene = voci.filter((v): v is readonly [string, string] => v[1] !== null);
  if (piene.length === 0) return "";
  return `<div class="gruppo-dati"><h4>${esc(titolo)}</h4><dl>${piene.map(([etichetta, valore]) => `<div${valore.length > VALORE_LUNGO ? ' class="largo"' : ""}><dt>${esc(etichetta)}</dt><dd>${esc(valore)}</dd></div>`).join("")}</dl></div>`;
};

/** Il box stampato di un'apparizione, senza il volantino: i prezzi in testa alla scheda, poi etichette e dati. */
interface BoxStampato {
  prezzi: string;
  dati: string;
}

/** Due apparizioni con lo stesso box stampato hanno la stessa chiave, e nella promozione stanno in una scheda sola. */
const chiaveBox = (b: BoxStampato): string => `${b.prezzi}\n${b.dati}`;

const boxStampato = (r: Riga): BoxStampato => {
  const prezzo = euro(numeroDi(r, "prezzo"));
  const barrato = euro(numeroDi(r, "prezzo_barrato"));
  const sconto = percento(numeroDi(r, "sconto_percentuale"));
  const prezzi = [
    prezzo ? `<span class="prezzo-box">${esc(prezzo)}</span>` : "",
    barrato ? `<s class="secondario">${esc(barrato)}</s>` : "",
    sconto ? `<span class="secondario">sconto ${esc(sconto)}</span>` : "",
  ].filter(Boolean).join(" ");
  const etichette = [
    leggiPercorso(r, "sottocosto") === true ? '<span class="etichetta accento">Sottocosto</span>' : "",
    leggiPercorso(r, "pilota") === false ? '<span class="etichetta">Nel box di un altro prodotto</span>' : "",
  ].join("");
  return {
    prezzi: prezzi ? `<p class="prezzi numeri">${prezzi}</p>` : "",
    dati: `${etichette ? `<div class="etichette">${etichette}</div>` : ""}
<div class="gruppi-dati">${elencoDati("Referenza", vociReferenza(r))}${elencoDati("Box", vociBox(r))}${elencoDati("Installazione", vociInstallazione(r))}</div>`,
  };
};

/**
 * Il volantino di un'apparizione, in piccolo: canale e area (o il nome del volantino) e la pagina. Il codice,
 * tecnico, si legge passandoci sopra.
 */
const volantinoInPiccolo = (r: Riga): string => {
  const canale = testoDi(r, "canale.nome");
  const area = testoDi(r, "area.nome");
  const nome = testoDi(r, "volantino.nome");
  const codice = testoDi(r, "volantino.codice");
  const pagina = numeroDi(r, "pagina");
  const testo = [canale && area ? `${canale} ${area}` : nome ?? canale ?? area ?? codice, pagina !== null ? `pagina ${pagina}` : null].filter(Boolean).join(", ");
  const dettaglio = [nome !== null && nome !== `${canale} ${area}` ? nome : null, codice].filter(Boolean).join(", ");
  return testo ? `<li class="etichetta volantino"${dettaglio ? ` title="${esc(dettaglio)}"` : ""}>${esc(testo)}</li>` : "";
};

/** Una scheda: lo stesso box stampato in uno o più volantini della promozione, con il ritaglio del primo che ne ha uno. */
const scheda = (righe: readonly Riga[], box: BoxStampato, classeRitaglio: string | null): string => {
  const volantini = righe.map(volantinoInPiccolo).filter(Boolean);
  const elenco = volantini.length > 0 ? `<ul class="volantini" aria-label="${volantini.length === 1 ? "Il volantino" : `I ${volantini.length} volantini`}">${volantini.join("")}</ul>` : "";
  return `<article class="apparizione">
${classeRitaglio ? `<span class="ritaglio ${classeRitaglio}" role="img" aria-label="Il box nel volantino"></span>` : '<span class="ritaglio vuoto"><span class="terziario">Nessun ritaglio</span></span>'}
<div class="apparizione-testi">
${elenco || box.prezzi ? `<div class="apparizione-capo">${elenco}${box.prezzi}</div>` : ""}
${box.dati}
</div>
</article>`;
};

/** Le apparizioni della stessa promozione stanno insieme: la promozione per id, o per nome, o per data. */
const chiavePromozione = (r: Riga): string =>
  testoDi(r, "promozione.id") ?? testoDi(r, "promozione.nome") ?? giornoDi(r, "promozione.valida_dal") ?? "";

/** I valori distinti di un campo, nell'ordine in cui compaiono. */
const diversi = (righe: readonly Riga[], percorso: string): string[] =>
  [...new Set(righe.map(r => testoDi(r, percorso)).filter((v): v is string => v !== null))];

/** Aree e canali dei volantini della promozione, in piccolo. */
const areeCanali = (righe: readonly Riga[]): string => {
  const aree = diversi(righe, "area.nome");
  const canali = diversi(righe, "canale.nome");
  const parti = [
    aree.length > 0 ? `${aree.length === 1 ? "Area" : "Aree"}: ${aree.join(", ")}.` : null,
    canali.length > 0 ? `${canali.length === 1 ? "Canale" : "Canali"}: ${canali.join(", ")}.` : null,
  ].filter(Boolean);
  return parti.length > 0 ? `<p class="terziario aree-canali">${esc(parti.join(" "))}</p>` : "";
};

/**
 * Le apparizioni divise per promozione, nell'ordine in cui compare la prima di ognuna (dalla più vecchia). Nella
 * promozione le apparizioni con lo stesso box stampato sono una scheda sola, con i loro volantini in piccolo.
 */
const elencoApparizioni = (righe: readonly Riga[], ritaglio: (r: Riga) => string | null, classeDi: (immagine: string | null) => string | null): string => {
  if (righe.length === 0) return "";
  const promozioni = new Map<string, Riga[]>();
  for (const r of righe) {
    const chiave = chiavePromozione(r);
    promozioni.set(chiave, [...(promozioni.get(chiave) ?? []), r]);
  }
  const blocchi = [...promozioni.values()].map(gruppo => {
    const prima = gruppo[0];
    const periodo = testoDi(prima, "periodo");
    const date = [dataBreve(giornoDi(prima, "promozione.valida_dal")), dataBreve(giornoDi(prima, "promozione.valida_al"))].filter(Boolean).join(" - ");
    const perBox = new Map<string, { box: BoxStampato; righe: Riga[] }>();
    for (const r of gruppo) {
      const box = boxStampato(r);
      const chiave = chiaveBox(box);
      perBox.set(chiave, { box, righe: [...(perBox.get(chiave)?.righe ?? []), r] });
    }
    const schede = [...perBox.values()].map(({ box, righe: uguali }) => scheda(uguali, box, classeDi(uguali.map(ritaglio).find(v => v !== null) ?? null)));
    return `<section class="promozione">
<div class="promozione-capo"><h3>${esc(testoDi(prima, "promozione.nome") ?? "Promozione senza nome")}</h3>${date ? `<span class="terziario numeri">${esc(date)}</span>` : ""}${periodo ? `<span class="etichetta${periodo === "attivi" ? " accento" : ""}">${esc(ETICHETTA_PERIODO[periodo] ?? periodo)}</span>` : ""}<span class="terziario">${gruppo.length === 1 ? "1 apparizione" : `${gruppo.length} apparizioni`}</span></div>
${areeCanali(gruppo)}
<div class="apparizioni">
${schede.join("\n")}
</div>
</section>`;
  });
  return `<section class="riquadro elenco">
<h2>Apparizioni</h2>
<p class="terziario sotto-titolo">Divise per promozione, dalla più vecchia alla più recente. I volantini con lo stesso box stampato stanno in una scheda sola.</p>
${blocchi.join("\n")}
</section>`;
};

const STILE = `
.testata{display:flex;gap:20px;align-items:center;margin-bottom:24px}
.foto-grande{width:168px;height:168px;background:var(--superficie) center/contain no-repeat;background-origin:content-box;border:1px solid var(--bordo);border-radius:12px;padding:8px;flex:none}
.testata-testi{display:grid;gap:2px;min-width:0}
.numeri-storia{margin-bottom:20px}
.caselle{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.casella{background:var(--superficie);border:1px solid var(--bordo);border-radius:12px;padding:14px 16px;display:grid;gap:2px;font-size:13px}
.casella .valore{font-size:22px;line-height:1.3;font-weight:650;color:var(--testo)}
.riepilogo{margin-top:12px;font-size:14px}
.riquadro + .riquadro{margin-top:20px}
.intestazione-grafico{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:baseline;justify-content:space-between;margin-bottom:8px}
.legenda{display:flex;flex-wrap:wrap;gap:4px 16px;list-style:none;margin:0;padding:0;font-size:13px;color:var(--testo-2)}
.legenda li{display:flex;align-items:center;gap:6px}
.grafico{display:block;width:100%;height:auto;overflow:visible}
.griglia{stroke:var(--bordo);stroke-width:1}
.asse-x,.tacca{stroke:var(--testo-3);stroke-width:1}
.asse{fill:var(--testo-3);font-size:12px;font-variant-numeric:tabular-nums}
.validita{stroke:var(--serie-1);stroke-width:2;stroke-linecap:round;opacity:.35}
.sconto{stroke:var(--serie-neutra);stroke-width:1;opacity:.6}
.andamento{fill:none;stroke:var(--serie-1);stroke-width:1.5;stroke-linejoin:round;opacity:.45}
.barrato{fill:var(--superficie);stroke:var(--serie-neutra);stroke-width:2}
.prezzo{fill:var(--serie-1);stroke:var(--superficie);stroke-width:2}
.bersaglio{fill:transparent}
.punto:hover .prezzo{r:7}
.punto:hover .validita{opacity:.8}
.nota-grafico{font-size:13px;margin-top:8px}
.vuoto{margin-top:8px}
.sotto-titolo{font-size:13px;margin:2px 0 4px}
.promozione{margin-top:16px}
.promozione + .promozione{padding-top:16px;border-top:1px solid var(--bordo)}
.promozione-capo{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-bottom:10px}
.promozione-capo h3{font-size:15px;line-height:1.3;font-weight:620;margin:0}
.apparizioni{display:grid;gap:10px}
.apparizione{display:grid;grid-template-columns:168px minmax(0,1fr);gap:20px;padding:16px;border:1px solid var(--bordo);border-radius:10px}
.ritaglio{display:block;width:168px;height:168px;background:var(--sfondo) center/contain no-repeat;background-origin:content-box;padding:6px;border-radius:8px}
.ritaglio.vuoto{display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px}
.apparizione-testi{display:grid;gap:12px;align-content:start;min-width:0}
.apparizione-capo{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 16px}
.volantini{display:flex;flex-wrap:wrap;gap:6px;list-style:none;margin:0;padding:0;min-width:0;flex:1 1 240px}
.volantino{cursor:default}
.prezzi{margin-left:auto}
.aree-canali{font-size:13px;margin:-4px 0 10px}
.prezzi{white-space:nowrap}
.prezzo-box{font-size:19px;font-weight:650;color:var(--testo)}
.etichette{display:flex;flex-wrap:wrap;gap:6px}
.gruppi-dati{display:grid;gap:14px}
.gruppo-dati h4{margin:0 0 8px;padding-bottom:4px;border-bottom:1px solid var(--bordo);font-size:12px;line-height:1.4;font-weight:600;color:var(--testo-3)}
.gruppo-dati dl{margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px 20px;font-size:14px;line-height:1.4;container-type:inline-size}
.gruppo-dati dl .largo{grid-column:span 2}
@container (max-width:279px){.gruppo-dati dl .largo{grid-column:auto}}
.gruppo-dati dt{font-size:12px;color:var(--testo-2)}
.gruppo-dati dd{margin:0;overflow-wrap:break-word}
@media (max-width:760px){.caselle{grid-template-columns:repeat(2,minmax(0,1fr))}.testata{align-items:flex-start}.foto-grande{width:112px;height:112px}.apparizione{grid-template-columns:1fr}.ritaglio{width:100%;height:200px}}`;

/** La pagina di storia_referenza dalla risposta: le righe della pagina restituita, come escono nel JSON. */
export const paginaStoriaReferenza = (risposta: RispostaInterfaccia): string => {
  const righe = cronologica(risposta.dati);
  const eanChiesto = typeof risposta.parametri.ean === "string" ? risposta.parametri.ean.trim() : "";
  const ean = (righe.length > 0 ? testoDi(righe[0], "ean") : null) ?? eanChiesto;

  // Ogni immagine diversa entra una volta sola, come classe dello stile: la stessa immagine in tante righe non pesa
  const classi = new Map<string, string>();
  const classeDi = (immagine: string | null): string | null => {
    if (!immagine) return null;
    if (!classi.has(immagine)) classi.set(immagine, `f${classi.size}`);
    return classi.get(immagine)!;
  };
  const ritaglio = (r: Riga): string | null => fotoBase64(leggiPercorso(r, "immagine_base64"));
  const elenco = elencoApparizioni(righe, ritaglio, classeDi);

  // In testa il ritaglio dell'apparizione più recente che ne ha uno; senza nessun ritaglio, la foto della referenza
  const dallaPiuRecente = [...righe].reverse();
  const ritaglioTestata = dallaPiuRecente.map(ritaglio).find(v => v !== null) ?? null;
  const fotoReferenza = ritaglioTestata ? null : dallaPiuRecente.map(r => fotoBase64(leggiPercorso(r, "foto_referenza_base64"))).find(v => v !== null) ?? null;
  const classeTestata = classeDi(ritaglioTestata ?? fotoReferenza);
  const fotoTestata: FotoTestata | null = classeTestata
    ? { classe: classeTestata, descrizione: ritaglioTestata ? "Il box nel volantino più recente" : "Foto della referenza" }
    : null;
  const stileFoto = [...classi].map(([immagine, classe]) => `.${classe}{background-image:url("${immagine}")}`).join("\n");

  const ultima = dallaPiuRecente.find(r => testoDi(r, "nome") !== null) ?? righe[righe.length - 1];
  const nome = ultima ? testoDi(ultima, "nome") : null;

  const dal = typeof risposta.parametri.dal === "string" && risposta.parametri.dal !== "" ? risposta.parametri.dal : null;
  const al = typeof risposta.parametri.al === "string" && risposta.parametri.al !== "" ? risposta.parametri.al : null;
  const intervallo = dal || al ? ` nell'intervallo chiesto (${[dal ? `dal ${dal}` : null, al ? `al ${al}` : null].filter(Boolean).join(" ")})` : "";

  const corpo = righe.length === 0
    ? `${testata(undefined, null, ean)}
<section class="riquadro"><h2>Nessuna apparizione</h2><p class="secondario vuoto">${risposta.totale > 0
      ? "Questa pagina non ha righe: le apparizioni sono nelle pagine precedenti."
      : `Questo EAN non compare in nessun volantino pubblicato${esc(intervallo)}.`}</p></section>`
    : `${testata(ultima, fotoTestata, ean)}
${numeri(righe)}
${grafico(righe)}
${elenco}`;

  return paginaHtml(risposta, {
    titolo: nome ? `${nome}, storia nei volantini` : `EAN ${ean}, storia nei volantini`,
    corpo,
    stile: `${STILE}${stileFoto}`,
  });
};
