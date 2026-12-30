import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const finti = vi.hoisted(() => ({ trovaIndirizzo: vi.fn(), haAvutoEdizioni: vi.fn(), sitoInLinea: vi.fn() }));
vi.mock('../../repositories/SitoPubblicoRepository', () => ({ trovaIndirizzo: finti.trovaIndirizzo, haAvutoEdizioni: finti.haAvutoEdizioni }));
vi.mock('../../services/sitoWeb/interruttore', () => ({ sitoInLinea: finti.sitoInLinea }));
vi.mock('../../services/configPerGdo', () => ({ idGdoCliente: vi.fn(async () => 'gdo-cliente') }));
vi.mock('../../logger', () => ({ log: { warn: vi.fn() } }));

import { rimandaVecchioIndirizzo } from '../vecchioIndirizzo';
import { AREA, CANALE, indirizzo, KIT } from './dati';

const app = express().get('/webpliant/volantino', rimandaVecchioIndirizzo).get('/webpliant/volantino', (_req, res) => void res.send('pagina di oggi'));
/** Come lo scrivono i QR e i collegamenti di oggi. */
const DEL_QR = { id: 'workspace-1', idArea: AREA, idCanale: CANALE, idGDO: 'gdo-cliente', idPagina: 'pagina-1' };
const chiedi = (parametri: Record<string, string>) => request(app).get('/webpliant/volantino').query(parametri).redirects(0);

beforeEach(() => {
  finti.sitoInLinea.mockReset().mockResolvedValue(true);
  finti.trovaIndirizzo.mockReset().mockResolvedValue(indirizzo());
  finti.haAvutoEdizioni.mockReset().mockResolvedValue(true);
});

describe('il vecchio volantino pubblico', () => {
  it('con il sito in linea rimanda all\'indirizzo dell\'insegna e dell\'area', async () => {
    for (const parametri of [DEL_QR, { ...DEL_QR, idPV: KIT, idSitemap: 's1' }, { ...DEL_QR, sessionWishlistId: 'lista-1' }]) {
      const res = await chiedi(parametri);
      expect([res.status, res.headers.location, res.headers['cache-control']]).toEqual([302, '/offerte/superstore/nord', 'no-store']);
    }
    expect(finti.trovaIndirizzo).toHaveBeenCalledWith('gdo-cliente', { idCanale: CANALE, idArea: AREA });
    // Conta aver avuto un'edizione, non che il volantino sia ancora visibile
    expect(finti.haAvutoEdizioni).toHaveBeenCalledWith('gdo-cliente', CANALE, AREA);
  });

  it('l\'editor e le sue anteprime non si rimandano mai, e non leggono niente', async () => {
    for (const parametro of ['isEditor', 'debug', 'date', 'dataSelezionata']) {
      expect((await chiedi({ ...DEL_QR, [parametro]: 'true' })).text).toBe('pagina di oggi');
    }
    expect(finti.sitoInLinea).not.toHaveBeenCalled();
    expect(finti.trovaIndirizzo).not.toHaveBeenCalled();
  });

  it('resta la pagina di oggi con il sito non in linea, senza un indirizzo o senza mai un\'edizione', async () => {
    finti.sitoInLinea.mockResolvedValueOnce(false);
    expect((await chiedi(DEL_QR)).text).toBe('pagina di oggi');
    finti.trovaIndirizzo.mockResolvedValueOnce(null);
    expect((await chiedi(DEL_QR)).text).toBe('pagina di oggi');
    finti.haAvutoEdizioni.mockResolvedValueOnce(false);
    expect((await chiedi(DEL_QR)).text).toBe('pagina di oggi');
  });

  it('senza un\'insegna o un\'area valide, o se il controllo fallisce, resta la pagina di oggi', async () => {
    for (const parametri of [{ idPagina: 'pagina-1' }, { ...DEL_QR, idArea: 'non-un-id' }, { ...DEL_QR, idCanale: '' }]) {
      expect((await chiedi(parametri)).text).toBe('pagina di oggi');
    }
    expect(finti.trovaIndirizzo).not.toHaveBeenCalled();

    finti.sitoInLinea.mockRejectedValueOnce(new Error('database fermo'));
    const res = await chiedi(DEL_QR);
    expect([res.status, res.text]).toEqual([200, 'pagina di oggi']);
  });
});
