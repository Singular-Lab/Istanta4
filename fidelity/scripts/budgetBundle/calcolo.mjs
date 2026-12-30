// Calcolo del budget del bundle client: quanto codice (JS e CSS, compresso) scarica ogni rotta.
// Modulo puro: legge solo il manifest di Vite e una funzione che misura i file, così si testa
// con un manifest finto. Lo usa scripts/budgetBundle.mjs dopo la build.

/**
 * @typedef {{ file: string, name?: string, src?: string, isEntry?: boolean, isDynamicEntry?: boolean,
 *   imports?: string[], dynamicImports?: string[], css?: string[] }} VoceManifest
 * @typedef {Record<string, VoceManifest>} Manifest
 * @typedef {{ gzip: number, brotli: number }} Dimensioni
 * @typedef {{ js: Dimensioni, css: Dimensioni }} MisuraRotta
 * @typedef {{ moduli: string[], ingresso?: string, vietati?: string[] }} Rotta moduli: percorsi
 *   sorgente (es. "src/pages/HubLogin/index.tsx") o nomi di chunk; ingresso: chiave del manifest da cui
 *   parte la rotta (predefinito CHIAVE_INGRESSO); vietati: chunk che non deve importare staticamente
 * @typedef {Rotta & { js: Dimensioni, css: Dimensioni }} BudgetRotta
 * @typedef {{ unita?: string, tolleranza: number, rotte: Record<string, BudgetRotta> }} Budget
 */

/** Chiave del manifest dell'HTML d'ingresso: il suo codice statico lo scarica ogni pagina dell'app. */
export const CHIAVE_INGRESSO = "index.html"

/**
 * Chiavi dei chunk indicati con la loro chiave o con il nome: un chunk condiviso da più pagine ha per
 * chiave il suo hash, che cambia a ogni build.
 *
 * @param {Manifest} manifest
 * @param {string} chunk
 * @returns {string[]}
 */
const chiaviDi = (manifest, chunk) =>
  manifest[chunk] ? [chunk] : Object.keys(manifest).filter((chiave) => manifest[chiave].name === chunk)

/**
 * Chiavi del manifest che il browser scarica per eseguire una rotta: i chunk dell'ingresso e dei
 * moduli e, ricorsivamente, quelli importati staticamente (gli import dinamici restano fuori, si
 * scaricano solo quando servono).
 *
 * @param {Manifest} manifest
 * @param {Rotta} rotta
 * @returns {Set<string>}
 */
function chiusuraStatica(manifest, { moduli, ingresso = CHIAVE_INGRESSO }) {
  const visitati = new Set()
  const daVisitare = [ingresso]
  for (const modulo of moduli) {
    const chiavi = chiaviDi(manifest, modulo)
    daVisitare.push(...(chiavi.length > 0 ? chiavi : [modulo]))
  }

  while (daVisitare.length > 0) {
    const chiave = daVisitare.pop()
    if (visitati.has(chiave)) continue
    visitati.add(chiave)
    const voce = manifest[chiave]
    if (!voce) {
      throw new Error(
        `Il modulo "${chiave}" non è nel manifest di Vite: è stato rinominato o non è più un chunk ` +
          "a sé (import dinamico diventato statico?). Aggiorna i moduli della rotta in budget.json."
      )
    }
    for (const importato of voce.imports ?? []) daVisitare.push(importato)
  }

  return visitati
}

/**
 * File JS e CSS che il browser scarica per eseguire una rotta.
 *
 * @param {Manifest} manifest
 * @param {Rotta} rotta
 * @returns {{ js: string[], css: string[] }}
 */
export function fileNecessari(manifest, rotta) {
  const js = new Set()
  const css = new Set()
  for (const chiave of chiusuraStatica(manifest, rotta)) {
    const voce = manifest[chiave]
    if (voce.file.endsWith(".js")) js.add(voce.file)
    for (const fileCss of voce.css ?? []) css.add(fileCss)
  }
  return { js: [...js].sort(), css: [...css].sort() }
}

/**
 * Chunk vietati che una rotta importa staticamente, un messaggio per ognuno. Un nome che non esiste
 * nella build è un errore: il divieto non controllerebbe più niente.
 *
 * @param {Manifest} manifest
 * @param {Record<string, Rotta>} rotte
 * @returns {string[]}
 */
export function chunkVietati(manifest, rotte) {
  const trovati = []
  for (const [nome, rotta] of Object.entries(rotte)) {
    if (!rotta.vietati) continue
    const chiusura = chiusuraStatica(manifest, rotta)
    for (const vietato of rotta.vietati) {
      const chiavi = chiaviDi(manifest, vietato)
      if (chiavi.length === 0) {
        throw new Error(
          `Il chunk vietato "${vietato}" della rotta "${nome}" non è nel manifest di Vite: aggiorna vietati in budget.json.`
        )
      }
      if (chiavi.some((chiave) => chiusura.has(chiave))) trovati.push(`${nome}: importa staticamente ${vietato}`)
    }
  }
  return trovati
}

/**
 * @param {string[]} file
 * @param {(file: string) => Dimensioni} misura
 * @returns {Dimensioni}
 */
function somma(file, misura) {
  return file.reduce(
    (totale, nome) => {
      const { gzip, brotli } = misura(nome)
      return { gzip: totale.gzip + gzip, brotli: totale.brotli + brotli }
    },
    { gzip: 0, brotli: 0 }
  )
}

/**
 * Dimensioni compresse (byte) del codice necessario a ogni rotta.
 *
 * @param {Manifest} manifest
 * @param {Record<string, Rotta>} rotte
 * @param {(file: string) => Dimensioni} misura dimensioni gzip e brotli di un file della build
 * @returns {Record<string, MisuraRotta>}
 */
export function misuraRotte(manifest, rotte, misura) {
  /** @type {Record<string, MisuraRotta>} */
  const misure = {}
  for (const [nome, rotta] of Object.entries(rotte)) {
    const { js, css } = fileNecessari(manifest, rotta)
    misure[nome] = { js: somma(js, misura), css: somma(css, misura) }
  }
  return misure
}

const KIB = 1024
const COMPRESSIONI = /** @type {const} */ (["gzip", "brotli"])
const TIPI = /** @type {const} */ (["js", "css"])

/**
 * Confronta le misure (byte) con il budget (KiB): una voce sfora quando supera il budget
 * maggiorato della tolleranza. Una rotta del budget senza misura è un errore.
 *
 * @param {Record<string, MisuraRotta>} misure
 * @param {Budget} budget
 * @returns {{ righe: Array<{ rotta: string, tipo: "js" | "css", compressione: "gzip" | "brotli",
 *   misuraKiB: number, budgetKiB: number, limiteKiB: number, variazione: number, sfora: boolean }>,
 *   sforamenti: string[] }}
 */
export function confrontaBudget(misure, budget) {
  const tolleranza = budget.tolleranza ?? 0
  const righe = []
  const sforamenti = []

  for (const [rotta, limiti] of Object.entries(budget.rotte)) {
    const misura = misure[rotta]
    if (!misura) {
      sforamenti.push(`${rotta}: nessuna misura per la rotta`)
      continue
    }
    for (const tipo of TIPI) {
      for (const compressione of COMPRESSIONI) {
        const budgetKiB = limiti[tipo][compressione]
        const misuraKiB = misura[tipo][compressione] / KIB
        const limiteKiB = budgetKiB * (1 + tolleranza)
        const sfora = misuraKiB > limiteKiB
        const variazione = budgetKiB > 0 ? misuraKiB / budgetKiB - 1 : misuraKiB > 0 ? Infinity : 0
        righe.push({ rotta, tipo, compressione, misuraKiB, budgetKiB, limiteKiB, variazione, sfora })
        if (sfora) {
          sforamenti.push(
            `${rotta} ${tipo} ${compressione}: ${misuraKiB.toFixed(1)} KiB oltre il limite di ` +
              `${limiteKiB.toFixed(1)} KiB (budget ${budgetKiB} KiB + ${(tolleranza * 100).toFixed(0)}%)`
          )
        }
      }
    }
  }

  return { righe, sforamenti }
}

/**
 * Budget con i valori misurati arrotondati per eccesso al KiB: serve per aggiornare budget.json
 * dopo una variazione voluta del bundle (`node scripts/budgetBundle.mjs --aggiorna`).
 *
 * @param {Record<string, MisuraRotta>} misure
 * @param {Budget} budget
 * @returns {Budget}
 */
export function budgetDaMisure(misure, budget) {
  /** @type {Record<string, BudgetRotta>} */
  const rotte = {}
  for (const [rotta, limiti] of Object.entries(budget.rotte)) {
    const misura = misure[rotta]
    if (!misura) throw new Error(`Nessuna misura per la rotta "${rotta}"`)
    const arrotonda = (/** @type {Dimensioni} */ d) => ({
      gzip: Math.ceil(d.gzip / KIB),
      brotli: Math.ceil(d.brotli / KIB)
    })
    rotte[rotta] = { ...limiti, js: arrotonda(misura.js), css: arrotonda(misura.css) }
  }
  return { ...budget, rotte }
}
