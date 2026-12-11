import { Op } from 'sequelize';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../../lib/enums';
import { BadRequestError } from '../../../../lib/errors';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { ReferenzeGruppo } from '../../models/referenze_gruppo';
import type { IPromoRepository } from '../../repositories/PromoRepository';
import { urlOlimpo } from '../../utils/urlOlimpo';
import { ReferenzeService } from '../ReferenzeService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

// Ricerca pubblica delle referenze di un workspace WebPliant (/api/ricercaReferenzePromo).
// I kit arrivano da getReferenzeWebPliant con i soli campi della risposta pubblica
// (spec referenze-webpliant, Referenze pubbliche per area e canale).

type Kit = { id: string; stato_lavorazione: string; visibile: boolean; webpliant: unknown[] };

const referenza = (id: string, dataFields: Record<string, unknown> | null) => ({ id, foto: [], foto_extra: [], data_fields: dataFields });

function kit(webpliant: unknown[], stato: string = STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO): Kit {
  return { id: `kit-${stato}`, stato_lavorazione: stato, visibile: true, webpliant };
}

function crea(kits: Kit[]) {
  vi.spyOn(ReferenzeGruppo, 'findAll').mockResolvedValue([] as unknown as Awaited<ReturnType<typeof ReferenzeGruppo.findAll>>);
  const getReferenzeWebPliant = vi.fn().mockResolvedValue(kits);
  const service = new ReferenzeService({} as unknown as IPromoRepository, { getReferenzeWebPliant } as unknown as IWebPliantService);
  return { service, getReferenzeWebPliant };
}

const richiesta = (query: unknown, areaCanale: { idArea?: unknown; idCanale?: unknown } = { idArea: 'a1', idCanale: 'c1' }) =>
  ({ query, idWorkspace: 'w1', ...areaCanale }) as unknown as Parameters<ReferenzeService['ricercaReferenzePromo']>[0];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReferenzeService.ricercaReferenzePromo', () => {
  it.each([
    ['vuota', ''],
    ['assente', undefined],
    ['non testuale', 42],
  ])('query %s: richiesta non valida (400) e nessuna lettura dei kit', async (_caso, query) => {
    const { service, getReferenzeWebPliant } = crea([]);

    const errore = await service.ricercaReferenzePromo(richiesta(query)).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(BadRequestError);
    expect((errore as BadRequestError).httpStatus).toBe(400);
    expect(getReferenzeWebPliant).not.toHaveBeenCalled();
  });

  it.each([
    ['senza area', undefined, 'c1'],
    ['senza canale', 'a1', null],
    ['con area vuota', '  ', 'c1'],
  ])('%s: richiesta non valida (400), non 404 ne 500', async (_caso, idArea, idCanale) => {
    const { service, getReferenzeWebPliant } = crea([kit([referenza('r1', { descrizione_uno: 'pasta' })])]);

    const errore = await service.ricercaReferenzePromo(richiesta('pasta', { idArea, idCanale })).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(BadRequestError);
    expect((errore as BadRequestError).httpStatus).toBe(400);
    expect(getReferenzeWebPliant).not.toHaveBeenCalled();
  });

  it('cerca nei kit dell\'area e del canale richiesti, alla data di oggi', async () => {
    const { service, getReferenzeWebPliant } = crea([kit([referenza('r1', { descrizione_uno: 'pasta' })])]);

    await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(getReferenzeWebPliant).toHaveBeenCalledWith('w1', expect.any(Date), 'a1', 'c1');
  });

  it('una referenza senza data_fields si salta senza errore', async () => {
    const { service } = crea([kit([referenza('r-null', null), referenza('r-pasta', { descrizione_uno: 'Pasta di semola' })])]);

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(risultati.map((r) => r.ref.id)).toEqual(['r-pasta']);
  });

  it('la corrispondenza esatta viene prima di quella parziale', async () => {
    const { service } = crea([kit([
      referenza('r-parziale', { descrizione_uno: 'Pastasciutta pronta' }),
      referenza('r-esatta', { descrizione_uno: 'Pasta corta' }),
      referenza('r-assente', { descrizione_uno: 'Riso' }),
    ])]);

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(risultati.map((r) => r.ref.id)).toEqual(['r-esatta', 'r-parziale']);
    expect(risultati[0].score).toBeGreaterThan(risultati[1].score);
  });

  it('ordina per punteggio decrescente, sommando le parole e i campi', async () => {
    const { service } = crea([kit([
      referenza('r-una-parola', { descrizione_uno: 'Pasta' }),
      referenza('r-due-campi', { descrizione_uno: 'Pasta', descrizione_due: 'pasta fresca' }),
      referenza('r-peso', { descrizione_peso: 'pasta' }),
    ])]);

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(risultati.map((r) => r.ref.id)).toEqual(['r-due-campi', 'r-una-parola', 'r-peso']);
  });

  it('cerca solo fra le referenze dei kit PUBBLICATI', async () => {
    const { service } = crea([
      kit([referenza('r-pubblicato', { descrizione_uno: 'pasta' })]),
      kit([referenza('r-in-revisione', { descrizione_uno: 'pasta' })], STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE),
    ]);

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(risultati.map((r) => r.ref.id)).toEqual(['r-pubblicato']);
  });
});

describe('ReferenzeService.ricercaReferenzePromo: foto di gruppo', () => {
  type Gruppo = { codice_referenza: string; guid_id_olympo: string; id_area?: string | null; id_canale?: string | null };

  // La tabella referenze_gruppo intera, nell'ordine di lettura. Area e canale nulli nel database
  // arrivano come null; le righe senza la chiave coprono i rami che confrontano con undefined.
  const TABELLA: Gruppo[] = [
    { codice_referenza: 'A', guid_id_olympo: 'g-A-a1c1', id_area: 'a1', id_canale: 'c1' },
    { codice_referenza: 'A', guid_id_olympo: 'g-A-nulli', id_area: null, id_canale: null },
    { codice_referenza: 'B', guid_id_olympo: 'g-B-a2c1', id_area: 'a2', id_canale: 'c1' },
    { codice_referenza: 'B', guid_id_olympo: 'g-B-generale' },
    { codice_referenza: 'C', guid_id_olympo: 'g-C-altrove', id_area: 'a9', id_canale: 'c9' },
    { codice_referenza: 'C', guid_id_olympo: 'g-C-altrove-bis', id_area: 'a8', id_canale: 'c8' },
    { codice_referenza: 'D', guid_id_olympo: 'g-D-canale', id_canale: 'c1' },
    { codice_referenza: 'E', guid_id_olympo: 'g-E-area', id_area: 'a1' },
    { codice_referenza: '7', guid_id_olympo: 'g-7', id_area: 'a1', id_canale: 'c1' },
    { codice_referenza: 'Z', guid_id_olympo: 'g-Z-non-richiesto', id_area: 'a1', id_canale: 'c1' },
  ];

  /** Copia congelata dell'abbinamento di prima, sull'intera tabella. */
  function fotoGruppoDiPrima(codice: unknown, idArea: string, idCanale: string): string | undefined {
    const conCodice = (r: Gruppo) => r.codice_referenza === codice;
    let gruppo = TABELLA.find(r => conCodice(r) && r.id_area === idArea && r.id_canale === idCanale);
    if (!gruppo) gruppo = TABELLA.find(r => conCodice(r) && r.id_area === undefined && r.id_canale === undefined);
    if (!gruppo) gruppo = TABELLA.find(r => conCodice(r) && r.id_area === undefined && r.id_canale === idCanale);
    if (!gruppo) gruppo = TABELLA.find(r => conCodice(r) && r.id_area === idArea && r.id_canale === undefined);
    if (!gruppo) gruppo = TABELLA.find(r => conCodice(r));
    return gruppo ? urlOlimpo('/foto/getThumbNailOnDemand', { guidId: gruppo.guid_id_olympo, performante: true }) : undefined;
  }

  /** Il database filtra per codice_referenza IN (...) e restituisce le righe nell'ordine della tabella. */
  function leggiDalDatabase() {
    return vi.spyOn(ReferenzeGruppo, 'findAll').mockImplementation((async (opzioni: { where: { codice_referenza: Record<symbol, string[]> } }) =>
      TABELLA.filter(r => opzioni.where.codice_referenza[Op.in].includes(r.codice_referenza))) as never);
  }

  const kitConCodici = () => kit([
    referenza('r-A', { descrizione_uno: 'pasta', codice_referenza: 'A' }),
    referenza('r-B', { descrizione_uno: 'pasta', codice_referenza: 'B' }),
    referenza('r-C', { descrizione_uno: 'pasta', codice_referenza: 'C' }),
    referenza('r-D', { descrizione_uno: 'pasta', codice_referenza: 'D' }),
    referenza('r-E', { descrizione_uno: 'pasta', codice_referenza: 'E' }),
    referenza('r-A-bis', { descrizione_uno: 'pasta', codice_referenza: 'A' }),
    // Codice numerico: nel database il codice e' testo, con === non si abbinava nemmeno prima
    referenza('r-7', { descrizione_uno: 'pasta', codice_referenza: 7 }),
    referenza('r-senza-codice', { descrizione_uno: 'pasta' }),
    referenza('r-senza-foto', { descrizione_uno: 'pasta', codice_referenza: 'F' }),
  ]);

  it('legge solo le foto di gruppo dei codici delle referenze, non tutta la tabella', async () => {
    const { service } = crea([kitConCodici(), kit([referenza('r-revisione', { descrizione_uno: 'pasta', codice_referenza: 'Z' })], STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE)]);
    const findAll = leggiDalDatabase();

    await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(findAll).toHaveBeenCalledTimes(1);
    // Ogni codice testuale una volta, nell'ordine delle referenze; niente codici dei kit non pubblicati
    expect(findAll).toHaveBeenCalledWith({ where: { codice_referenza: { [Op.in]: ['A', 'B', 'C', 'D', 'E', 'F'] } }, raw: true });
  });

  it('abbina a ogni referenza la stessa foto di gruppo di quando si leggeva tutta la tabella', async () => {
    const { service } = crea([kitConCodici()]);
    leggiDalDatabase();

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    const fotoGruppo = Object.fromEntries(risultati.map((r) => [r.ref.id, r.ref.fotoGruppo]));
    const codici: Record<string, unknown> = { 'r-A': 'A', 'r-B': 'B', 'r-C': 'C', 'r-D': 'D', 'r-E': 'E', 'r-A-bis': 'A', 'r-7': 7, 'r-senza-codice': undefined, 'r-senza-foto': 'F' };
    expect(fotoGruppo).toEqual(Object.fromEntries(Object.entries(codici).map(([id, codice]) => [id, fotoGruppoDiPrima(codice, 'a1', 'c1')])));
    // Ogni ramo dell'abbinamento e' coperto
    expect(fotoGruppo['r-A']).toContain('guidId=g-A-a1c1&');
    expect(fotoGruppo['r-B']).toContain('guidId=g-B-generale&');
    expect(fotoGruppo['r-C']).toContain('guidId=g-C-altrove&');
    expect(fotoGruppo['r-D']).toContain('guidId=g-D-canale&');
    expect(fotoGruppo['r-E']).toContain('guidId=g-E-area&');
    expect(fotoGruppo['r-7']).toBeUndefined();
    expect(fotoGruppo['r-senza-foto']).toBeUndefined();
  });

  it('senza codici testuali non legge le foto di gruppo', async () => {
    const { service } = crea([kit([
      referenza('r-senza-codice', { descrizione_uno: 'pasta' }),
      referenza('r-numerico', { descrizione_uno: 'pasta', codice_referenza: 7 }),
    ])]);
    const findAll = leggiDalDatabase();

    const risultati = await service.ricercaReferenzePromo(richiesta('pasta'));

    expect(findAll).not.toHaveBeenCalled();
    expect(risultati.map((r) => [r.ref.id, r.ref.fotoGruppo])).toEqual([['r-senza-codice', undefined], ['r-numerico', undefined]]);
  });
});
