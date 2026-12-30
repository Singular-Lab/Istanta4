import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import resolveConfig from "tailwindcss/resolveConfig";
import loadConfig from "tailwindcss/loadConfig";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Il sito delle offerte e' un ingresso a parte: chi lo apre dal telefono non deve scaricare il codice
// dell'app. Si seguono gli import nei sorgenti, anche quelli a richiesta, che il budget non conta.

const RADICE = path.resolve(__dirname, "../..");
const INGRESSO = "src/sito/ingresso.tsx";

interface Importazione {
  da: string;
  /** File del repository, oppure nome del pacchetto. */
  verso: string;
  dinamica: boolean;
}

/** Il nome del pacchetto, senza il percorso interno. */
const pacchetto = (modulo: string) => modulo.split("/").slice(0, modulo.startsWith("@") ? 2 : 1).join("/");

function risolvi(da: string, modulo: string): string {
  if (!modulo.startsWith(".") && !modulo.startsWith("@/")) return pacchetto(modulo);
  const base = modulo.startsWith("@/") ? path.join(RADICE, "src", modulo.slice(2)) : path.resolve(RADICE, path.dirname(da), modulo);
  const file = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(
    candidato => existsSync(candidato) && statSync(candidato).isFile()
  );
  if (!file) throw new Error(`Import non risolto in ${da}: ${modulo}`);
  return path.relative(RADICE, file);
}

/** Gli import di un file che restano dopo la compilazione: quelli di soli tipi spariscono. */
function importazioni(da: string): Importazione[] {
  if (!/\.tsx?$/.test(da)) return [];
  const sorgente = ts.createSourceFile(da, readFileSync(path.join(RADICE, da), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const trovate: Importazione[] = [];
  const aggiungi = (modulo: ts.Expression, dinamica: boolean) => {
    if (ts.isStringLiteralLike(modulo)) trovate.push({ da, verso: risolvi(da, modulo.text), dinamica });
  };
  const visita = (nodo: ts.Node) => {
    if (ts.isImportDeclaration(nodo) && !nodo.importClause?.isTypeOnly) aggiungi(nodo.moduleSpecifier, false);
    if (ts.isExportDeclaration(nodo) && nodo.moduleSpecifier && !nodo.isTypeOnly) aggiungi(nodo.moduleSpecifier, false);
    if (ts.isCallExpression(nodo) && nodo.expression.kind === ts.SyntaxKind.ImportKeyword) aggiungi(nodo.arguments[0], true);
    ts.forEachChild(nodo, visita);
  };
  visita(sorgente);
  return trovate;
}

/** Tutti gli import raggiunti dai file dati, di passaggio in passaggio. */
function raggiunte(partenza: string[], conDinamiche: boolean): Importazione[] {
  const visti = new Set(partenza);
  const daVisitare = [...partenza];
  const tutte: Importazione[] = [];
  for (let file = daVisitare.pop(); file !== undefined; file = daVisitare.pop()) {
    for (const importazione of importazioni(file)) {
      if (importazione.dinamica && !conDinamiche) continue;
      tutte.push(importazione);
      if (!importazione.verso.startsWith("src/") && !importazione.verso.startsWith("lib/")) continue;
      if (visti.has(importazione.verso)) continue;
      visti.add(importazione.verso);
      daVisitare.push(importazione.verso);
    }
  }
  return tutte;
}

const sorgenti = (cartella: string): string[] =>
  readdirSync(path.join(RADICE, cartella), { recursive: true, encoding: "utf8" })
    .filter(nome => /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome))
    .map(nome => path.join(cartella, nome));

const PACCHETTI_VIETATI = ["react-router", "react-router-dom", "@tanstack/react-query", "framer-motion", "i18next", "react-i18next"];
const FILE_VIETATI = /^(lib\/server_call|src\/query\/|src\/components\/Base\/Lucide\/|src\/assets\/css\/webpliant\/)/;
const vietata = ({ verso }: Importazione) => PACCHETTI_VIETATI.includes(verso) || FILE_VIETATI.test(verso);
const descrivi = ({ da, verso }: Importazione) => `${da} importa ${verso}`;

describe("confini del sito delle offerte", () => {
  const delSito = raggiunte([...sorgenti("src/sito"), ...sorgenti("src/components/Sfogliabile")], true);

  it("nessun import porta alle chiamate dell'app, a react-query, al router o alle icone in blocco", () => {
    expect(delSito.filter(vietata).map(descrivi)).toEqual([]);
  });

  it("lo stesso controllo trova quegli import nel volantino degli insight", () => {
    const trovati = raggiunte(["src/components/FlyerInsights/volantino/VolantinoSfogliabile.tsx"], true).filter(vietata);
    expect(trovati.map(({ verso }) => verso)).toEqual(
      expect.arrayContaining(["src/components/Base/Lucide/index.tsx", "@tanstack/react-query", "lib/server_call.ts"])
    );
  });

  it("solo l'ingresso importa un foglio di stile", () => {
    const conStile = delSito.filter(({ verso }) => /\.s?css$/.test(verso));
    expect(conStile.map(descrivi)).toEqual([`${INGRESSO} importa src/sito/sito.css`]);
  });

  it("lo sfogliabile si carica solo a richiesta", () => {
    const sfogliabile = ({ verso }: Importazione) => verso.startsWith("src/components/Sfogliabile/");
    expect(raggiunte([INGRESSO], false).filter(sfogliabile).map(descrivi)).toEqual([]);
    expect(raggiunte([INGRESSO], true).some(sfogliabile)).toBe(true);
  });

  it("le classi del sito hanno gli stessi token dell'app: l'anteprima interna mostra la stessa pagina", () => {
    const tema = (file: string) => resolveConfig(loadConfig(path.join(RADICE, file))).theme;
    expect(tema("tailwind.sito.config.js")).toEqual(tema("tailwind.config.js"));
  });
});
