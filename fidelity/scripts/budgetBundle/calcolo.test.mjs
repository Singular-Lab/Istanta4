import { describe, expect, it } from "vitest"
import { budgetDaMisure, chunkVietati, confrontaBudget, fileNecessari, misuraRotte } from "./calcolo.mjs"

// Manifest finto: l'ingresso importa react e la base; il login importa la base (già comune) e un
// form; la dashboard importa chart.js e, solo dinamicamente, xlsx (che non va contato). Il sito ha un
// ingresso suo, che usa react e non la base, e carica lo sfogliabile a richiesta.
const manifest = {
  "index.html": {
    file: "assets/js/ingresso.js",
    isEntry: true,
    imports: ["_react.js", "_base.js"],
    css: ["assets/css/ingresso.css"]
  },
  "_react.js": { file: "assets/js/react.js", name: "vendor-core" },
  "_base.js": { file: "assets/js/base.js", name: "vendor-router", imports: ["_react.js"], css: ["assets/css/base.css"] },
  "_form.js": { file: "assets/js/form.js", imports: ["_base.js"] },
  "_chart.js": { file: "assets/js/chart.js" },
  "_xlsx.js": { file: "assets/js/xlsx.js", isDynamicEntry: true },
  "src/pages/Login/index.tsx": {
    file: "assets/js/login.js",
    isDynamicEntry: true,
    imports: ["_form.js", "_base.js"],
    css: ["assets/css/login.css"]
  },
  "src/pages/Dashboard/index.tsx": {
    file: "assets/js/dashboard.js",
    isDynamicEntry: true,
    imports: ["_chart.js", "_react.js"],
    dynamicImports: ["_xlsx.js"]
  },
  "src/sito/ingresso.tsx": {
    file: "assets/js/sito.js",
    isEntry: true,
    imports: ["_react.js"],
    dynamicImports: ["src/sito/Sfogliabile.tsx"],
    css: ["assets/css/sito.css"]
  },
  "src/sito/Sfogliabile.tsx": { file: "assets/js/sfogliabile.js", isDynamicEntry: true, imports: ["_react.js"] }
}

// Dimensioni finte: gzip = lunghezza del nome * 1000, brotli = 80% del gzip
const misura = (file) => ({ gzip: file.length * 1000, brotli: file.length * 800 })

describe("fileNecessari", () => {
  it("il codice comune è la chiusura statica dell'ingresso, con il suo CSS", () => {
    expect(fileNecessari(manifest, { moduli: [] })).toEqual({
      js: ["assets/js/base.js", "assets/js/ingresso.js", "assets/js/react.js"],
      css: ["assets/css/base.css", "assets/css/ingresso.css"]
    })
  })

  it("una rotta aggiunge al codice comune i chunk statici dei suoi moduli, una volta sola", () => {
    expect(fileNecessari(manifest, { moduli: ["src/pages/Login/index.tsx"] })).toEqual({
      js: ["assets/js/base.js", "assets/js/form.js", "assets/js/ingresso.js", "assets/js/login.js", "assets/js/react.js"],
      css: ["assets/css/base.css", "assets/css/ingresso.css", "assets/css/login.css"]
    })
  })

  it("un chunk condiviso si indica con il nome: la sua chiave è un hash", () => {
    expect(fileNecessari(manifest, { ingresso: "src/sito/ingresso.tsx", moduli: ["vendor-router"] }).js).toEqual([
      "assets/js/base.js",
      "assets/js/react.js",
      "assets/js/sito.js"
    ])
  })

  it("non conta gli import dinamici: si scaricano solo quando servono", () => {
    const { js } = fileNecessari(manifest, { moduli: ["src/pages/Dashboard/index.tsx"] })
    expect(js).toContain("assets/js/chart.js")
    expect(js).not.toContain("assets/js/xlsx.js")
  })

  it("una rotta con un ingresso suo non comprende il codice comune dell'app", () => {
    const ingresso = "src/sito/ingresso.tsx"
    expect(fileNecessari(manifest, { ingresso, moduli: [] })).toEqual({
      js: ["assets/js/react.js", "assets/js/sito.js"],
      css: ["assets/css/sito.css"]
    })
    expect(fileNecessari(manifest, { ingresso, moduli: ["src/sito/Sfogliabile.tsx"] }).js).toEqual([
      "assets/js/react.js",
      "assets/js/sfogliabile.js",
      "assets/js/sito.js"
    ])
  })

  it("fallisce con un messaggio chiaro se un modulo della rotta non è nel manifest", () => {
    expect(() => fileNecessari(manifest, { moduli: ["src/pages/Rinominata/index.tsx"] })).toThrow(
      /src\/pages\/Rinominata\/index\.tsx.*budget\.json/
    )
  })
})

describe("misuraRotte", () => {
  it("somma gzip e brotli dei file JS e CSS di ogni rotta", () => {
    const misure = misuraRotte(manifest, { comune: { moduli: [] }, login: { moduli: ["src/pages/Login/index.tsx"] } }, misura)
    const lunghezza = (nomi) => nomi.reduce((totale, nome) => totale + nome.length, 0)
    const jsComune = lunghezza(["assets/js/base.js", "assets/js/ingresso.js", "assets/js/react.js"])
    expect(misure.comune.js).toEqual({ gzip: jsComune * 1000, brotli: jsComune * 800 })
    expect(misure.login.js.gzip).toBe((jsComune + lunghezza(["assets/js/form.js", "assets/js/login.js"])) * 1000)
    expect(misure.login.css.gzip).toBe(
      lunghezza(["assets/css/base.css", "assets/css/ingresso.css", "assets/css/login.css"]) * 1000
    )
  })
})

describe("chunkVietati", () => {
  const rotta = (dati) => ({ sito: { ingresso: "src/sito/ingresso.tsx", moduli: [], ...dati } })

  it("accetta una rotta che non importa i chunk vietati, o li carica solo a richiesta", () => {
    expect(chunkVietati(manifest, rotta({ vietati: ["vendor-router", "index.html", "src/sito/Sfogliabile.tsx"] }))).toEqual([])
    expect(chunkVietati(manifest, { comune: { moduli: [] } })).toEqual([])
  })

  it("segnala il chunk vietato raggiunto da un modulo della rotta, per nome o per chiave", () => {
    const vietati = ["vendor-router", "_base.js"]
    expect(chunkVietati(manifest, rotta({ moduli: ["src/pages/Login/index.tsx"], vietati }))).toEqual([
      "sito: importa staticamente vendor-router",
      "sito: importa staticamente _base.js"
    ])
  })

  it("fallisce se il chunk vietato non esiste nella build: il divieto non varrebbe più", () => {
    expect(() => chunkVietati(manifest, rotta({ vietati: ["i18n"] }))).toThrow(/"i18n".*"sito".*budget\.json/)
  })
})

describe("confrontaBudget", () => {
  const misureKiB = (jsGzip) => ({
    comune: { js: { gzip: jsGzip * 1024, brotli: 80 * 1024 }, css: { gzip: 10 * 1024, brotli: 8 * 1024 } }
  })
  const budget = {
    unita: "KiB",
    tolleranza: 0.03,
    rotte: { comune: { moduli: [], js: { gzip: 100, brotli: 90 }, css: { gzip: 10, brotli: 8 } } }
  }

  it("accetta una misura entro la tolleranza", () => {
    const { sforamenti, righe } = confrontaBudget(misureKiB(102.9), budget)
    expect(sforamenti).toEqual([])
    expect(righe).toHaveLength(4)
    expect(righe.find((r) => r.tipo === "js" && r.compressione === "gzip")?.variazione).toBeCloseTo(0.029)
  })

  it("segnala la voce che supera il budget oltre la tolleranza", () => {
    const { sforamenti, righe } = confrontaBudget(misureKiB(103.5), budget)
    expect(sforamenti).toHaveLength(1)
    expect(sforamenti[0]).toMatch(/^comune js gzip: 103\.5 KiB oltre il limite di 103\.0 KiB/)
    expect(righe.filter((r) => r.sfora)).toHaveLength(1)
  })

  it("segnala una rotta del budget senza misura", () => {
    expect(confrontaBudget({}, budget).sforamenti).toEqual(["comune: nessuna misura per la rotta"])
  })
})

describe("budgetDaMisure", () => {
  it("arrotonda per eccesso al KiB e conserva moduli, ingresso e chunk vietati delle rotte", () => {
    const rotta = { moduli: ["src/pages/Login/index.tsx"], ingresso: "src/sito/ingresso.tsx", vietati: ["i18n"] }
    const budget = {
      unita: "KiB",
      tolleranza: 0.03,
      rotte: { login: { ...rotta, js: { gzip: 1, brotli: 1 }, css: { gzip: 1, brotli: 1 } } }
    }
    const misure = { login: { js: { gzip: 100 * 1024 + 1, brotli: 90 * 1024 }, css: { gzip: 512, brotli: 0 } } }
    expect(budgetDaMisure(misure, budget)).toEqual({
      unita: "KiB",
      tolleranza: 0.03,
      rotte: { login: { ...rotta, js: { gzip: 101, brotli: 90 }, css: { gzip: 1, brotli: 0 } } }
    })
  })
})
