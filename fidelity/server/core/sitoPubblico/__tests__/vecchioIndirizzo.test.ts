import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({ trovaIndirizzo: vi.fn(), haAvutoEdizioni: vi.fn(), sitoInLinea: vi.fn(), idGdoCliente: vi.fn() }));
vi.mock('../../repositories/SitoPubblicoRepository', () => ({ trovaIndirizzo: finti.trovaIndirizzo, haAvutoEdizioni: finti.haAvutoEdizioni }));
vi.mock('../../services/sitoWeb/interruttore', () => ({ sitoInLinea: finti.sitoInLinea }));
vi.mock('../../services/configPerGdo', () => ({ idGdoCliente: finti.idGdoCliente }));
vi.mock('../../logger', () => ({ log: { warn: vi.fn() } }));

import { PERCORSI_VECCHIO_WEBPLIANT, rispondiVecchioIndirizzo } from '../vecchioIndirizzo';
import { AREA, CANALE, indirizzo, KIT } from './dati';

/** Come in server.ts: dopo il vecchio WebPliant viene la SPA. */
const app = express().get(PERCORSI_VECCHIO_WEBPLIANT, rispondiVecchioIndirizzo).get(/.*/, (_req, res) => void res.send('SPA'));
/** Come lo scrivono i QR gia' stampati. */
const DEL_QR = { id: 'workspace-1', idArea: AREA, idCanale: CANALE, idGDO: 'gdo-cliente', idPagina: 'pagina-1' };
const chiedi = (parametri: Record<string, string>, percorso = '/webpliant/volantino') => request(app).get(percorso).query(parametri).redirects(0);
const PAGINE = ['/webpliant', '/webpliant/', '/webpliant/volantino', '/webpliant/volantino/ricetta', '/webpliant/ricerca', '/webpliant/wishlist', '/webpliant/barcode-reader', '/webpliant/altro'];

beforeEach(() => {
  finti.idGdoCliente.mockReset().mockResolvedValue('gdo-cliente');
  finti.sitoInLinea.mockReset().mockResolvedValue(true);
  finti.trovaIndirizzo.mockReset().mockResolvedValue(indirizzo());
  finti.haAvutoEdizioni.mockReset().mockResolvedValue(true);
});

describe('i vecchi indirizzi del WebPliant con il sito delle offerte in linea', () => {
  it('rimandano all\'indirizzo dell\'insegna e dell\'area, qualunque altro parametro abbiano', async () => {
    for (const parametri of [DEL_QR, { ...DEL_QR, idPV: KIT, idSitemap: 's1' }, { ...DEL_QR, sessionWishlistId: 'lista-1' }, { ...DEL_QR, isEditor: 'true' }, { ...DEL_QR, date: '2099-01-01' }]) {
      const res = await chiedi(parametri);
      expect([res.status, res.headers.location, res.headers['cache-control']]).toEqual([302, '/offerte/superstore/nord', 'no-store']);
    }
    expect(finti.trovaIndirizzo).toHaveBeenCalledWith('gdo-cliente', { idCanale: CANALE, idArea: AREA });
    // Conta aver avuto un'edizione, non che il volantino sia ancora visibile
    expect(finti.haAvutoEdizioni).toHaveBeenCalledWith('gdo-cliente', CANALE, AREA);
  });

  it('senza un indirizzo o senza mai un\'edizione rimandano all\'ingresso del sito', async () => {
    finti.trovaIndirizzo.mockResolvedValueOnce(null);
    expect((await chiedi(DEL_QR)).headers.location).toBe('/offerte');
    finti.haAvutoEdizioni.mockResolvedValueOnce(false);
    expect((await chiedi(DEL_QR)).headers.location).toBe('/offerte');
  });

  it('senza un\'insegna o un\'area valide rimandano all\'ingresso del sito, senza cercare niente', async () => {
    for (const parametri of [{ idPagina: 'pagina-1' }, { ...DEL_QR, idArea: 'non-un-id' }, { ...DEL_QR, idCanale: '' }]) {
      const res = await chiedi(parametri);
      expect([res.status, res.headers.location]).toEqual([302, '/offerte']);
    }
    expect(finti.trovaIndirizzo).not.toHaveBeenCalled();
  });

  it('vale per tutte le vecchie pagine', async () => {
    for (const percorso of PAGINE) expect((await chiedi({}, percorso)).headers.location, percorso).toBe('/offerte');
  });
});

describe('i vecchi indirizzi del WebPliant senza il sito in linea', () => {
  it('rispondono 410 con un messaggio, senza leggere indirizzi ed edizioni', async () => {
    finti.sitoInLinea.mockResolvedValue(false);

    for (const percorso of PAGINE) {
      const res = await chiedi(DEL_QR, percorso);
      expect([res.status, res.headers['cache-control'], res.headers.location], percorso).toEqual([410, 'no-store', undefined]);
      expect(res.text).toContain('Questo volantino non è più disponibile.');
    }
    expect(finti.trovaIndirizzo).not.toHaveBeenCalled();
    expect(finti.haAvutoEdizioni).not.toHaveBeenCalled();
  });

  it('anche in un\'installazione senza cliente', async () => {
    finti.idGdoCliente.mockResolvedValue(null);

    expect((await chiedi(DEL_QR)).status).toBe(410);
    expect(finti.sitoInLinea).not.toHaveBeenCalled();
  });

  it('un controllo che fallisce e\' un 503: la pagina puo\' tornare', async () => {
    finti.sitoInLinea.mockRejectedValueOnce(new Error('database fermo'));

    const res = await chiedi(DEL_QR);

    expect([res.status, res.headers['cache-control']]).toEqual([503, 'no-store']);
    expect(res.text).toContain('Riprova fra qualche minuto');
    expect(res.text).not.toContain('database fermo');
  });
});

it('gli altri indirizzi restano alla SPA', async () => {
  for (const percorso of ['/webliant/workspace', '/webpliant-disponibili', '/hub']) expect((await chiedi({}, percorso)).text, percorso).toBe('SPA');
});
