import { vi } from 'vitest';
import { REGIA_VUOTA } from '../../../../lib/sitoWeb/regia/tipi';

/**
 * Le letture del sito delle offerte, al posto dei repository. In ogni test:
 * vi.mock('<repository>', async () => (await import('<questo file>')).<nome>), poi `azzeraLetture` in beforeEach.
 */
export const sitoPubblico = {
  contenutoEdizione: vi.fn(), haAvutoEdizioni: vi.fn(), indirizziDelSito: vi.fn(), ritocchiDeiVolantini: vi.fn(), trovaIndirizzo: vi.fn(), vesteDelVolantino: vi.fn(),
  volantiniDelSito: vi.fn(),
};
export const regiaWeb = { regiePubblicate: vi.fn() };
export const vesteWeb = { contenutoImmagineVeste: vi.fn(), graficheDellaGdo: vi.fn() };
export const negoziWeb = { negoziDelSito: vi.fn(), negozioNelVolantino: vi.fn() };

/** Un sito senza volantini, e volantini senza ritocchi, veste, regia ne' punti vendita. */
export function azzeraLetture(): void {
  for (const lettura of [sitoPubblico, regiaWeb, vesteWeb, negoziWeb].flatMap(repository => Object.values(repository))) lettura.mockReset();
  sitoPubblico.haAvutoEdizioni.mockResolvedValue(false);
  sitoPubblico.indirizziDelSito.mockResolvedValue([]);
  sitoPubblico.ritocchiDeiVolantini.mockResolvedValue(new Map());
  sitoPubblico.trovaIndirizzo.mockResolvedValue(null);
  sitoPubblico.vesteDelVolantino.mockResolvedValue(null);
  sitoPubblico.volantiniDelSito.mockResolvedValue([]);
  regiaWeb.regiePubblicate.mockImplementation(async (_idGdo: string, chiavi: readonly unknown[]) => chiavi.map(() => REGIA_VUOTA));
  vesteWeb.contenutoImmagineVeste.mockResolvedValue(null);
  vesteWeb.graficheDellaGdo.mockResolvedValue([]);
  negoziWeb.negoziDelSito.mockResolvedValue([]);
  negoziWeb.negozioNelVolantino.mockResolvedValue(true);
}
