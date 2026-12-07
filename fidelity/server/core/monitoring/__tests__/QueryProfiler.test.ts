import type { Sequelize } from 'sequelize';
import { describe, expect, it, vi } from 'vitest';
import { LUNGHEZZA_MASSIMA_SQL, QueryProfiler, type QueryProfilerConfig } from '../QueryProfiler';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Il profiler avvolge ogni query di Sequelize: lavoro e memoria per query devono restare limitati
// anche con SQL enormi (una INSERT con un file inline) e con molte query lente diverse.

/** Profiler su un Sequelize finto, con le query avvolte come in produzione. */
function profilerAttivo(config: Partial<QueryProfilerConfig> = {}) {
  const sequelize = { query: vi.fn(async () => []) } as unknown as Sequelize;
  const profiler = new QueryProfiler(sequelize, { enableLogging: false, ...config });
  profiler.startProfiling();
  const esegui = (sql: string) => (sequelize as unknown as { query: (sql: string) => Promise<unknown> }).query(sql);
  return { profiler, esegui };
}

/** recordQuery con una durata scelta dal test: con il Sequelize finto la durata vera e' casuale. */
function registra(profiler: QueryProfiler, sql: string, durata: number): void {
  (profiler as unknown as { recordQuery(sql: string, durata: number): void }).recordQuery(sql, durata);
}

/** Nome di tabella solo con lettere: normalizeQuery cambia le cifre in "?" e le renderebbe uguali. */
const tabella = (n: number): string => {
  let nome = '';
  let resto = n;
  do {
    nome = String.fromCharCode(97 + (resto % 26)) + nome;
    resto = Math.floor(resto / 26);
  } while (resto > 0);
  return `tabella_${nome}`;
};

describe('QueryProfiler: SQL enormi', () => {
  it('una query da 5 MB si conserva entro il limite, nello storico e fra le lente', async () => {
    const { profiler, esegui } = profilerAttivo({ slowQueryThresholdMs: 0 });
    const enorme = `INSERT INTO "tracciati" ("blobfile_tracciati") VALUES (E'\\\\x${'ab'.repeat(2.5 * 1024 * 1024)}')`;
    expect(enorme.length).toBeGreaterThan(5 * 1024 * 1024);

    await esegui(enorme);

    const [registrata] = profiler.getRecentQueries(1);
    expect(registrata.sql.length).toBeLessThanOrEqual(LUNGHEZZA_MASSIMA_SQL);
    // Tipo e tabella si leggono ancora dall'inizio della query
    expect(registrata.type).toBe('INSERT');
    expect(registrata.table).toBe('tracciati');
    const [lenta] = profiler.getSlowQueries(1);
    expect(lenta.query.length).toBeLessThanOrEqual(LUNGHEZZA_MASSIMA_SQL);
  });

  it('le query sotto il limite restano intere', async () => {
    const { profiler, esegui } = profilerAttivo();

    await esegui('SELECT "id" FROM "promo" WHERE "stato" = \'VALIDA\'');

    expect(profiler.getRecentQueries(1)[0]).toMatchObject({ sql: 'SELECT ? FROM ? WHERE ? = ?', type: 'SELECT', table: 'promo' });
  });
});

describe('QueryProfiler: query lente', () => {
  it('ne tiene al massimo 500 diverse, qualunque sia il numero di query', () => {
    const { profiler } = profilerAttivo();

    for (let i = 0; i < 2000; i++) registra(profiler, `SELECT * FROM ${tabella(i)}`, 150 + (i % 7));

    expect(profiler.getStatistics().slowQueries).toBe(500);
    expect(profiler.getSlowQueries(1000)).toHaveLength(500);
  });

  it('a mappa piena esce la query col tempo totale minore: le piu pesanti restano', () => {
    const { profiler } = profilerAttivo({ maxSlowQueries: 3 });
    registra(profiler, 'SELECT * FROM pesante', 5000);
    registra(profiler, 'SELECT * FROM leggera', 120);
    registra(profiler, 'SELECT * FROM media', 800);

    registra(profiler, 'SELECT * FROM nuova', 300);

    expect(profiler.getSlowQueries(10).map(q => q.query)).toEqual(['SELECT * FROM pesante', 'SELECT * FROM media', 'SELECT * FROM nuova']);
  });

  it('una query gia vista si aggrega senza togliere nessuna', () => {
    const { profiler } = profilerAttivo({ maxSlowQueries: 2 });
    registra(profiler, 'SELECT * FROM prima', 200);
    registra(profiler, 'SELECT * FROM seconda', 150);

    registra(profiler, 'SELECT * FROM seconda', 150);

    expect(profiler.getSlowQueries(10).map(q => [q.query, q.calls, q.totalTime])).toEqual([
      ['SELECT * FROM seconda', 2, 300],
      ['SELECT * FROM prima', 1, 200],
    ]);
  });
});

describe('QueryProfiler: storico delle query', () => {
  /** Lo storico di prima: push e shift su un array, ultime `limit` con slice. */
  function storicoDiPrima(sql: string[], massimo: number) {
    const storico: string[] = [];
    for (const s of sql) {
      storico.push(s);
      if (storico.length > massimo) storico.shift();
    }
    return (limit?: number) => storico.slice(-(limit ?? 50));
  }

  it.each([1, 5, 1000])('con %i query al massimo restituisce le stesse query, nello stesso ordine, di prima', (massimo) => {
    const { profiler } = profilerAttivo({ maxStoredQueries: massimo });
    const sql = Array.from({ length: 2 * massimo + 3 }, (_, i) => `SELECT * FROM ${tabella(i)}`);

    for (const s of sql) registra(profiler, s, 1);

    const diPrima = storicoDiPrima(sql, massimo);
    for (const limit of [undefined, 0, 1, 3, massimo, massimo + 10, -2]) {
      expect(profiler.getRecentQueries(limit).map(q => q.sql)).toEqual(diPrima(limit));
    }
    expect(profiler.getStatistics().totalQueries).toBe(massimo);
  });

  it('prima di riempirsi e dopo clearMetrics tiene l ordine di arrivo', () => {
    const { profiler } = profilerAttivo({ maxStoredQueries: 4 });
    for (const t of ['a', 'b', 'c', 'd', 'e', 'f']) registra(profiler, `SELECT * FROM ${t}`, 1);

    profiler.clearMetrics();
    for (const t of ['x', 'y']) registra(profiler, `SELECT * FROM ${t}`, 1);

    expect(profiler.getRecentQueries().map(q => q.table)).toEqual(['x', 'y']);
  });

  it('con maxStoredQueries a 0 non tiene nulla, come prima', () => {
    const { profiler } = profilerAttivo({ maxStoredQueries: 0 });

    registra(profiler, 'SELECT 1', 1);

    expect(profiler.getRecentQueries()).toEqual([]);
  });
});
