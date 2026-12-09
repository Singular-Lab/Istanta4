import { leggiPercorso } from "../../utils/apiQuery.js";
import { dataBreve, esc, euro, fotoBase64, paginaHtml, percento, type RispostaInterfaccia } from "../../utils/paginaInterfacciaApi.js";

/**
 * La pagina dimostrativa di storia_referenza (spec fidelity/api-per-gdo, "Interfaccia dimostrativa a
 * richiesta"): come si è comportata nel tempo la referenza con l'EAN chiesto. In alto la referenza, poi i numeri
 * della sua storia, il prezzo nel tempo (un punto per ogni apparizione, alla data della sua promozione) e
 * l'elenco delle apparizioni dalla più vecchia.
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

const testata = (ultima: Riga | undefined, foto: string | null, ean: string): string => {
  const nome = ultima ? testoDi(ultima, "nome") : null;
  const dettagli = ultima ? ["marca", "formato", "gusto"].map(c => testoDi(ultima, c)).filter((v): v is string => v !== null) : [];
  const linea = ultima ? testoDi(ultima, "linea.nome") : null;
  const codice = ultima ? testoDi(ultima, "codice_referenza") : null;
  return `<header class="testata">
${foto ? `<img class="foto-grande" src="${esc(foto)}" alt="${esc(nome ?? `EAN ${ean}`)}">` : '<div class="foto-grande vuota" aria-hidden="true"></div>'}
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

const elencoApparizioni = (righe: readonly Riga[], classeFoto: (r: Riga) => string | null): string => {
  if (righe.length === 0) return "";
  const corpo = righe.map(r => {
    const periodo = testoDi(r, "periodo");
    const date = [dataBreve(giornoDi(r, "promozione.valida_dal")), dataBreve(giornoDi(r, "promozione.valida_al"))].filter(Boolean).join(" - ");
    const prezzo = euro(numeroDi(r, "prezzo"));
    const prezzoReferenza = numeroDi(r, "prezzo_referenza");
    const diverso = prezzoReferenza !== null && prezzoReferenza !== numeroDi(r, "prezzo");
    const pagina = numeroDi(r, "pagina");
    const foto = classeFoto(r);
    const luogo = [testoDi(r, "volantino.codice"), testoDi(r, "canale.nome"), testoDi(r, "area.nome")].filter(Boolean).join(", ");
    return `<tr>
<td><p>${esc(testoDi(r, "promozione.nome") ?? "Promozione senza nome")}</p><p class="terziario numeri">${esc(date)}</p>${periodo ? `<span class="etichetta${periodo === "attivi" ? " accento" : ""}">${esc(ETICHETTA_PERIODO[periodo] ?? periodo)}</span>` : ""}</td>
<td><p>${esc(testoDi(r, "volantino.nome") ?? "")}</p><p class="terziario">${esc(luogo)}</p>${leggiPercorso(r, "pilota") === false ? '<span class="etichetta">Nel box di un altro prodotto</span>' : ""}</td>
<td class="numero numeri">${pagina !== null ? esc(pagina) : ""}</td>
<td class="numero numeri"><p class="forte">${esc(prezzo ?? "")}</p>${diverso ? `<p class="terziario">referenza ${esc(euro(prezzoReferenza))}</p>` : ""}${leggiPercorso(r, "sottocosto") === true ? '<span class="etichetta accento">Sottocosto</span>' : ""}</td>
<td class="numero numeri secondario">${esc(euro(numeroDi(r, "prezzo_barrato")) ?? "")}</td>
<td class="numero numeri">${esc(percento(numeroDi(r, "sconto_percentuale")) ?? "")}</td>
<td>${esc(testoDi(r, "meccanica") ?? "")}</td>
<td>${foto ? `<span class="foto ${foto}" role="img" aria-label="Foto della referenza"></span>` : ""}</td>
</tr>`;
  });
  return `<section class="riquadro">
<h2>Apparizioni</h2>
<p class="terziario sotto-titolo">Dalla più vecchia alla più recente.</p>
<div class="tabella-scorre">
<table>
<thead><tr><th scope="col">Promozione</th><th scope="col">Volantino</th><th scope="col" class="numero">Pagina</th><th scope="col" class="numero">Prezzo</th><th scope="col" class="numero">Barrato</th><th scope="col" class="numero">Sconto</th><th scope="col">Meccanica</th><th scope="col"><span class="nascosto">Foto</span></th></tr></thead>
<tbody>
${corpo.join("\n")}
</tbody>
</table>
</div>
</section>`;
};

const STILE = `
.testata{display:flex;gap:20px;align-items:center;margin-bottom:24px}
.foto-grande{width:112px;height:112px;object-fit:contain;background:var(--superficie);border:1px solid var(--bordo);border-radius:12px;padding:8px;flex:none}
.foto-grande.vuota{background:var(--superficie)}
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
.sotto-titolo{font-size:13px;margin:2px 0 12px}
.tabella-scorre{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:14px}
th{text-align:left;font-weight:550;color:var(--testo-2);font-size:13px;padding:8px 12px;border-bottom:1px solid var(--bordo);white-space:nowrap}
td{padding:10px 12px;border-bottom:1px solid var(--bordo);vertical-align:top}
tbody tr:last-child td{border-bottom:0}
td p + .etichetta,td .etichetta{margin-top:4px}
.numero{text-align:right}
td.numero{white-space:nowrap}
.forte{font-weight:620}
.foto{display:block;width:48px;height:48px;background:var(--superficie) center/contain no-repeat;border-radius:6px}
.nascosto{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:760px){.caselle{grid-template-columns:repeat(2,minmax(0,1fr))}.testata{align-items:flex-start}.foto-grande{width:80px;height:80px}}
`;

/** La pagina di storia_referenza dalla risposta: le righe della pagina restituita, come escono nel JSON. */
export const paginaStoriaReferenza = (risposta: RispostaInterfaccia): string => {
  const righe = cronologica(risposta.dati);
  const eanChiesto = typeof risposta.parametri.ean === "string" ? risposta.parametri.ean.trim() : "";
  const ean = (righe.length > 0 ? testoDi(righe[0], "ean") : null) ?? eanChiesto;

  // Ogni foto diversa entra una volta sola, come classe dello stile: la stessa foto in tante righe non pesa
  const classi = new Map<string, string>();
  const classeFoto = (r: Riga): string | null => {
    const foto = fotoBase64(leggiPercorso(r, "immagine_base64"));
    if (!foto) return null;
    if (!classi.has(foto)) classi.set(foto, `f${classi.size}`);
    return classi.get(foto)!;
  };
  const elenco = elencoApparizioni(righe, classeFoto);
  const stileFoto = [...classi].map(([foto, classe]) => `.${classe}{background-image:url("${foto}")}`).join("\n");

  const ultima = [...righe].reverse().find(r => testoDi(r, "nome") !== null) ?? righe[righe.length - 1];
  const fotoTestata = [...righe].reverse().map(r => fotoBase64(leggiPercorso(r, "immagine_base64"))).find(v => v !== null) ?? null;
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
