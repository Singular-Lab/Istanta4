import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Il server non esegue codice del client: i componenti React arrivano solo da dist/ssr, gia' compilati, e
 * cio' che serve a tutti e due sta in lib/. Un import di codice da src/ caricherebbe nel server componenti,
 * store e css che in produzione non ci sono. Passano gli import di soli tipi, che spariscono alla
 * compilazione, e src/ssr: i pochi file senza interfaccia scritti per il server e per il browser.
 */

const server = fileURLToPath(new URL('../..', import.meta.url));
const client = path.join(path.dirname(path.resolve(server)), 'src');
const consentiti = path.join(client, 'ssr');

const dentro = (cartella: string, file: string): boolean => file === cartella || file.startsWith(cartella + path.sep);

const nomiDiSoliTipi = (nomi: ts.NamedImportBindings | ts.NamedExportBindings | undefined): boolean =>
  !!nomi && (ts.isNamedImports(nomi) || ts.isNamedExports(nomi)) && nomi.elements.length > 0 && nomi.elements.every(nome => nome.isTypeOnly);

/** I moduli che il file carica davvero: import e export non di soli tipi, import() e require(). */
function moduliCaricati(sorgente: ts.SourceFile): string[] {
  const moduli: string[] = [];
  const visita = (nodo: ts.Node): void => {
    if (ts.isImportDeclaration(nodo) && ts.isStringLiteral(nodo.moduleSpecifier)) {
      const clausola = nodo.importClause;
      const soliTipi = !!clausola && (clausola.isTypeOnly || (!clausola.name && nomiDiSoliTipi(clausola.namedBindings)));
      if (!soliTipi) moduli.push(nodo.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(nodo) && nodo.moduleSpecifier && ts.isStringLiteral(nodo.moduleSpecifier)) {
      if (!nodo.isTypeOnly && !nomiDiSoliTipi(nodo.exportClause)) moduli.push(nodo.moduleSpecifier.text);
    } else if (ts.isCallExpression(nodo) && nodo.arguments.length > 0 && ts.isStringLiteralLike(nodo.arguments[0])
      && (nodo.expression.kind === ts.SyntaxKind.ImportKeyword || nodo.expression.getText(sorgente) === 'require')) {
      moduli.push(nodo.arguments[0].text);
    }
    ts.forEachChild(nodo, visita);
  };
  visita(sorgente);
  return moduli;
}

function importVietati(file: string, testo: string): string[] {
  // L'analisi e' lenta: solo per i file che nominano una cartella src
  if (!testo.includes('src/')) return [];
  return moduliCaricati(ts.createSourceFile(file, testo, ts.ScriptTarget.Latest))
    .filter(modulo => modulo.startsWith('.'))
    .filter(modulo => {
      const destinazione = path.resolve(path.dirname(file), modulo);
      return dentro(client, destinazione) && !dentro(consentiti, destinazione);
    });
}

const eSorgente = (file: string): boolean =>
  /\.(?:ts|tsx|js|mjs)$/.test(file) && !/\.(?:test|spec)\.\w+$|\.d\.ts$/.test(file)
  && !file.split(path.sep).some(cartella => cartella === '__tests__' || cartella === 'node_modules');

describe('import del server dal client', () => {
  it('nessun file di server/ carica codice di src/ fuori da src/ssr', () => {
    const file = readdirSync(server, { recursive: true, encoding: 'utf8' }).filter(eSorgente);
    const vietati = file.flatMap(relativo => {
      const assoluto = path.join(server, relativo);
      return importVietati(assoluto, readFileSync(assoluto, 'utf8')).map(modulo => `${relativo}: ${modulo}`);
    });

    expect(file.length).toBeGreaterThan(100);
    expect(vietati).toEqual([]);
  });

  it.each([
    ["import { PaginaSito } from '../../../src/sito/PaginaSito';", 1],
    ["import '../../../src/sito/sito.css';", 1],
    ["import Pagina, { type Dati } from '../../../src/sito/PaginaSito';", 1],
    ["export * from '../../../src/sito/PaginaSito';", 1],
    ["const pagina = await import('../../../src/sito/PaginaSito');", 1],
    ["import type { Dati } from '../../../src/sito/PaginaSito';", 0],
    ["import { type Dati } from '../../../src/sito/PaginaSito';", 0],
    ["import { serializzaDatiSsr } from '../../../src/ssr/serializza';", 0],
    // server/src, non il client
    ["import { getRedisClient } from '../../src/shared/cache/redis.client';", 0],
  ])('riconosce %s', (riga, vietati) => {
    expect(importVietati(path.join(server, 'core/sitoPubblico/prova.ts'), riga)).toHaveLength(vietati);
  });
});
