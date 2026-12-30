import { describe, expect, it } from 'vitest';
import {
  bloccoTipiDiExport,
  guidDeiTipi,
  messaggioTipiConMateriale,
  promoChiusa,
  tipiRichiestiValidi,
  tipiSalvati,
  tipiTolti,
  unisciTipiDiExport,
  type TipoDiExportSalvato,
} from '../tipiDiExportKit';

// TASK-4a7463f3: le regole dei tipi di export di un kit avviato

const VOL = '11111111-1111-4111-8111-111111111111';
const WEB = '22222222-2222-4222-8222-222222222222';
const POP = '33333333-3333-4333-8333-333333333333';

const tipo = (id: string, altro: Partial<TipoDiExportSalvato> = {}): TipoDiExportSalvato => ({ tipo_di_export_guid_id: id, ...altro });

describe('tipiRichiestiValidi', () => {
  it('serve almeno un tipo, e ogni tipo ha un identificativo valido', () => {
    expect(tipiRichiestiValidi([tipo(VOL)])).toBe(true);
    expect(tipiRichiestiValidi([])).toBe(false);
    expect(tipiRichiestiValidi([tipo(VOL), tipo('stampa')])).toBe(false);
    expect(tipiRichiestiValidi([tipo('')])).toBe(false);
  });
});

describe('tipiSalvati', () => {
  it('legge l\'identificativo anche nella forma dei kit piu\' vecchi e tiene il resto', () => {
    const filtro = [{ titolo_filtro: 'Solo food' }];

    const letti = tipiSalvati([{ tipo_di_export_guid_id: VOL, filtro }, { tipoDiExportGuidID: WEB, use_webhook: true }]);

    expect(guidDeiTipi(letti)).toEqual([VOL, WEB]);
    expect(letti[0].filtro).toBe(filtro);
    expect(letti[1].use_webhook).toBe(true);
  });

  it('una colonna vuota da\' un elenco vuoto', () => {
    expect(tipiSalvati(null)).toEqual([]);
    expect(tipiSalvati(undefined)).toEqual([]);
  });
});

describe('unisciTipiDiExport', () => {
  it('i tipi che restano tengono filtro e webhook, i nuovi si aggiungono in fondo', () => {
    const salvati = [tipo(VOL, { filtro: [{ titolo_filtro: 'Solo food' }], use_webhook: true, webhook_events: 'pubblicato' }), tipo(WEB)];

    const uniti = unisciTipiDiExport(salvati, [tipo(POP, { filtro: [] }), tipo(VOL, { filtro: [], use_webhook: false })]);

    expect(uniti).toEqual([salvati[0], tipo(POP, { filtro: [] })]);
  });

  it('un tipo chiesto due volte conta una volta sola', () => {
    expect(guidDeiTipi(unisciTipiDiExport([], [tipo(VOL), tipo(VOL), tipo(WEB)]))).toEqual([VOL, WEB]);
  });

  it('un kit senza tipi salvati prende quelli chiesti', () => {
    expect(guidDeiTipi(unisciTipiDiExport(null, [tipo(VOL)]))).toEqual([VOL]);
  });
});

describe('tipiTolti', () => {
  it('sono quelli salvati che la richiesta non ha piu\'', () => {
    expect(tipiTolti([tipo(VOL), tipo(WEB)], [tipo(WEB), tipo(POP)])).toEqual([VOL]);
    expect(tipiTolti([tipo(VOL)], [tipo(VOL)])).toEqual([]);
    expect(tipiTolti(null, [tipo(VOL)])).toEqual([]);
  });
});

describe('bloccoTipiDiExport', () => {
  const kit = { stati: ['IN_LAVORAZIONE'], maschera: false, statoPromo: 'IN_LAVORAZIONE', superadmin: false };

  it('in lavorazione, con errori o in revisione i tipi si cambiano', () => {
    for (const stato of ['IN_LAVORAZIONE', 'IN_LAVORAZIONE_CON_ERRORI', 'IN_REVISIONE']) {
      expect(bloccoTipiDiExport({ ...kit, stati: [stato] })).toBeNull();
    }
  });

  it('su un kit pubblicato non si cambiano, neanche per il Superadmin', () => {
    expect(bloccoTipiDiExport({ ...kit, stati: ['PUBBLICATO'], superadmin: true })).toMatch(/^Il kit è pubblicato/);
  });

  it('un solo figlio pubblicato ferma tutto il kit maschera', () => {
    expect(bloccoTipiDiExport({ ...kit, maschera: true, stati: ['IN_LAVORAZIONE', 'PUBBLICATO'] })).toMatch(/^Uno dei kit del kit maschera è pubblicato/);
    expect(bloccoTipiDiExport({ ...kit, maschera: true, stati: ['IN_LAVORAZIONE', 'IN_REVISIONE'] })).toBeNull();
  });

  it('su una promo chiusa li cambia solo il Superadmin', () => {
    for (const statoPromo of ['VALIDA', 'VALIDA_CON_ERRORI', 'ARCHIVIATA']) {
      expect(promoChiusa(statoPromo)).toBe(true);
      expect(bloccoTipiDiExport({ ...kit, statoPromo })).toMatch(/solo un Superadmin/);
      expect(bloccoTipiDiExport({ ...kit, statoPromo, superadmin: true })).toBeNull();
    }
    expect(promoChiusa('IN_LAVORAZIONE')).toBe(false);
    expect(promoChiusa(null)).toBe(false);
  });
});

describe('messaggioTipiConMateriale', () => {
  it('nomina i tipi che non si tolgono, al singolare e al plurale', () => {
    expect(messaggioTipiConMateriale(['Volantino'])).toBe('Il tipo di export Volantino ha già del materiale in questo kit: non si può togliere.');
    expect(messaggioTipiConMateriale(['Volantino', 'Web'])).toBe('I tipi di export Volantino, Web hanno già del materiale in questo kit: non si possono togliere.');
  });
});
