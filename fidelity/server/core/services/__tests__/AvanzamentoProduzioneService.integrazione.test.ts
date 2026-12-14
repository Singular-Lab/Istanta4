import type { Request } from 'express';
import { beforeEach, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../../../lib/errors';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaGdo, creaKitRuntime, creaLogFile, creaTipoExport } from '../../../__tests__/integrazione/dati';
import { AvanzamentoProduzioneRepository } from '../../repositories/AvanzamentoProduzioneRepository';
import { AvanzamentoProduzioneService, DURATA_CACHE_NON_AVVIATI_MS } from '../AvanzamentoProduzioneService';
import type { FonteKitNonAvviati } from '../MaterialiService';

const GIORNO_MS = 24 * 60 * 60 * 1000;

/** Una voce di getAllKitPerGestioneLavorazione per un kit previsto e non avviato. */
const daAvviare = (guidId: string, titolo: string, kit: { idArea: string; idCanale: string; idFormato: string }) => ({
  isDesignKit: true,
  lavorazioneStarted: false,
  guidId,
  titolo,
  nome: `Nome di ${titolo}`,
  tipo: 'AUTOMATICO',
  guidArea: kit.idArea,
  nomeArea: 'Toscana',
  guidCanale: kit.idCanale,
  nomeCanale: 'Superstore',
  guidFormato: kit.idFormato,
});

// La pagina Avanzamento produzione su PostgreSQL: promo in corso della GDO per scadenza della
// lavorazione, kit volantino e POP con i file per stato, kit non avviati da Istanta.
describeConDatabase('AvanzamentoProduzioneService: promo in corso e kit della GDO', () => {
  usaDatabase();
  const req = {} as Request;
  const istanta = {
    getAllKitPerGestioneLavorazione: vi.fn<FonteKitNonAvviati['getAllKitPerGestioneLavorazione']>(),
  };
  let adesso: number;
  const servizio = () => new AvanzamentoProduzioneService(new AvanzamentoProduzioneRepository(), istanta, { ora: () => adesso });

  beforeEach(async () => {
    await svuotaTabelle('gdo', 'promo', 'formati', 'tipi_export');
    istanta.getAllKitPerGestioneLavorazione.mockReset();
    istanta.getAllKitPerGestioneLavorazione.mockResolvedValue({ lavorazioni: [], volantini: [] });
    adesso = Date.now();
  });

  it('solo le promo in corso della GDO, dalla scadenza della lavorazione più vicina, con i giorni che mancano', async () => {
    const idGdo = await creaGdo();
    await creaKitRuntime({ idGdo, nomePromo: 'Fra nove giorni', statoPromo: 'IN_LAVORAZIONE', dataScadenza: new Date(adesso + 9 * GIORNO_MS) });
    await creaKitRuntime({ idGdo, nomePromo: 'Senza scadenza', statoPromo: 'PIANIFICATA' });
    await creaKitRuntime({ idGdo, nomePromo: 'In ritardo', statoPromo: 'IN_RITARDO', dataScadenza: new Date(adesso - 2 * GIORNO_MS) });
    await creaKitRuntime({ idGdo, nomePromo: 'Già valida', statoPromo: 'VALIDA', dataScadenza: new Date(adesso - 5 * GIORNO_MS) });
    await creaKitRuntime({ nomePromo: 'Di un\'altra GDO', statoPromo: 'IN_LAVORAZIONE', dataScadenza: new Date(adesso) });

    const { promozioni } = await servizio().getAvanzamento(idGdo, req);

    expect(promozioni.map(p => [p.nome, p.stato, p.giorniAllaScadenza])).toEqual([
      ['In ritardo', 'IN_RITARDO', -2],
      ['Fra nove giorni', 'IN_LAVORAZIONE', 9],
      ['Senza scadenza', 'PIANIFICATA', null],
    ]);
    expect(promozioni[0].scadenzaLavorazione).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(istanta.getAllKitPerGestioneLavorazione).toHaveBeenCalledTimes(3);
    // Senza GDO (Superadmin o Agenzia senza GDO): tutte le promo in corso
    expect((await servizio().getAvanzamento(null, req)).promozioni).toHaveLength(4);
  });

  it('kit volantino e POP, avviati e non avviati, con i file per stato dell\'ultima versione', async () => {
    const volantino = await creaKitRuntime({ statoPromo: 'IN_LAVORAZIONE', titolo: 'VOL TO SS', statoLavorazione: 'IN_REVISIONE' });
    const promo = { idGdo: volantino.idGdo, idPromo: volantino.idPromo };
    const pop = await creaKitRuntime({ promo, titolo: 'POP TO SS', tipoLavorazione: 2, statoLavorazione: 'IN_LAVORAZIONE_CON_ERRORI' });
    await creaKitRuntime({ promo, titolo: 'Manuale', tipo: 'MANUALE', statoLavorazione: 'IN_LAVORAZIONE' });
    await creaKitRuntime({ promo, titolo: 'Eliminato', statoLavorazione: 'ELIMINATO' });
    await creaKitRuntime({ promo, titolo: 'Formato senza tipo', tipoLavorazione: 0, statoLavorazione: 'IN_LAVORAZIONE' });
    const correggo = await creaTipoExport('CORREGGO');
    await creaFile({ nome: 'p1.pdf', idRuntime: volantino.idRuntime });
    await creaFile({ nome: 'p2.pdf', idRuntime: volantino.idRuntime });
    await creaFile({ nome: 'bozza.pdf', idRuntime: volantino.idRuntime, tipoExport: correggo });
    for (const nome of ['a.pdf', 'b.pdf', 'c.pdf']) await creaFile({ nome, idRuntime: pop.idRuntime });
    await creaLogFile({ idKitRuntime: pop.idRuntime, nomeFile: 'a.pdf', versione: 1, stato: 'ERRORE' });
    await creaLogFile({ idKitRuntime: pop.idRuntime, nomeFile: 'a.pdf', versione: 2, stato: 'ACCETTATO' });
    await creaLogFile({ idKitRuntime: pop.idRuntime, nomeFile: 'b.pdf', versione: 1, stato: 'ERRORE' });
    istanta.getAllKitPerGestioneLavorazione.mockResolvedValue({
      lavorazioni: [
        daAvviare('d0000000-0000-4000-8000-000000000001', 'POP TO CY', pop),
        // Il kit design del volantino è già avviato: non si ripete
        daAvviare(volantino.idDesign, 'VOL TO SS', volantino),
      ],
      volantini: [],
    });

    const [promozione] = (await servizio().getAvanzamento(volantino.idGdo, req)).promozioni;

    expect(promozione.nonAvviatiDisponibili).toBe(true);
    expect(promozione.kit.map(k => [k.titolo, k.tipo, k.stato, k.numeroFile, k.fileAccettati, k.fileInErrore])).toEqual([
      ['POP TO SS', 'POP', 'IN_LAVORAZIONE_CON_ERRORI', 3, 1, 1],
      ['VOL TO SS', 'VOL', 'IN_REVISIONE', 2, 0, 0],
      ['POP TO CY', 'POP', 'NON_AVVIATO', 0, 0, 0],
    ]);
    expect(promozione.kit[0]).toMatchObject({ id: pop.idRuntime, area: { id: pop.idArea, nome: 'Toscana' }, canale: { nome: 'Superstore' } });
    expect(promozione.kit[0].avviatoIl).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(promozione.kit[2]).toMatchObject({ id: null, idDesign: 'd0000000-0000-4000-8000-000000000001', avviatoIl: null });
    // Nome leggibile del kit (spec interfaccia-operatore "Nome leggibile del kit di lavorazione"):
    // formato, insegna e area per l'avviato, quello della lista della promo per il non avviato
    expect(promozione.kit[1]).toMatchObject({ titolo: 'VOL TO SS', nome: 'Volantino, Superstore Toscana' });
    expect(promozione.kit[2].nome).toBe('Nome di POP TO CY');
  });

  it('se Istanta non risponde la promo mostra i kit avviati e dice che i non avviati mancano', async () => {
    const volantino = await creaKitRuntime({ statoPromo: 'IN_SCADENZA', statoLavorazione: 'IN_LAVORAZIONE' });
    istanta.getAllKitPerGestioneLavorazione.mockRejectedValue(new Error('Istanta non raggiungibile'));

    const [promozione] = (await servizio().getAvanzamento(volantino.idGdo, req)).promozioni;

    expect(promozione.nonAvviatiDisponibili).toBe(false);
    expect(promozione.kit.map(k => k.stato)).toEqual(['IN_LAVORAZIONE']);
  });

  it('i kit non avviati si riusano per un minuto; una risposta fallita non si tiene', async () => {
    const volantino = await creaKitRuntime({ statoPromo: 'IN_LAVORAZIONE', statoLavorazione: 'IN_LAVORAZIONE' });
    const avanzamento = servizio();
    istanta.getAllKitPerGestioneLavorazione.mockRejectedValueOnce(new Error('Istanta non raggiungibile'));

    expect((await avanzamento.getAvanzamento(volantino.idGdo, req)).promozioni[0].nonAvviatiDisponibili).toBe(false);
    expect((await avanzamento.getAvanzamento(volantino.idGdo, req)).promozioni[0].nonAvviatiDisponibili).toBe(true);
    await avanzamento.getAvanzamento(volantino.idGdo, req);
    expect(istanta.getAllKitPerGestioneLavorazione).toHaveBeenCalledTimes(2);

    adesso += DURATA_CACHE_NON_AVVIATI_MS + 1;
    await avanzamento.getAvanzamento(volantino.idGdo, req);
    expect(istanta.getAllKitPerGestioneLavorazione).toHaveBeenCalledTimes(3);
  });

  // Pianificazione promo (spec avanzamento-produzione, "Pianificazione delle promo")
  /** Mezzogiorno di un giorno italiano: resta lo stesso giorno anche con l'ora legale. */
  const giorno = (iso: string) => new Date(`${iso}T12:00:00+01:00`);
  const MARZO = { dal: '2027-03-01', al: '2027-03-31' };

  it('pianificazione: promo non eliminate della GDO dalla consegna alla fine della validita\', con le fasi', async () => {
    const idGdo = await creaGdo();
    await creaKitRuntime({ idGdo, nomePromo: 'Consegna a marzo', statoPromo: 'IN_LAVORAZIONE', dataScadenza: giorno('2027-03-20'),
      validitaDal: giorno('2027-04-10'), validitaAl: giorno('2027-04-20'), offsetVisibilita: 3 });
    await creaKitRuntime({ idGdo, nomePromo: 'Valida a marzo', statoPromo: 'VALIDA', dataScadenza: giorno('2027-02-20'),
      validitaDal: giorno('2027-03-01'), validitaAl: giorno('2027-03-14') });
    await creaKitRuntime({ idGdo, nomePromo: 'Eliminata', statoPromo: 'ELIMINATA', validitaDal: giorno('2027-03-01'), validitaAl: giorno('2027-03-14') });
    await creaKitRuntime({ idGdo, nomePromo: 'Consegna a fine aprile', statoPromo: 'PIANIFICATA', dataScadenza: giorno('2027-04-25'),
      validitaDal: giorno('2027-05-10'), validitaAl: giorno('2027-05-20') });
    await creaKitRuntime({ nomePromo: 'Di un\'altra GDO', statoPromo: 'IN_LAVORAZIONE', validitaDal: giorno('2027-03-01'), validitaAl: giorno('2027-03-14') });

    const { dal, al, promozioni } = await servizio().getPianificazione(MARZO, idGdo, req);

    expect([dal, al]).toEqual(['2027-03-01', '2027-03-31']);
    expect(promozioni.map(p => [p.nome, p.stato, p.consegna, p.visibileDal, p.dal, p.al, p.nomeGdo])).toEqual([
      ['Valida a marzo', 'VALIDA', '2027-02-20', null, '2027-03-01', '2027-03-14', null],
      ['Consegna a marzo', 'IN_LAVORAZIONE', '2027-03-20', '2027-04-07', '2027-04-10', '2027-04-20', null],
    ]);
    expect(promozioni[0].registrazione).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(promozioni[1].kit.map(k => k.stato)).toEqual(['PUBBLICATO']);
    // I kit non avviati si chiedono a Istanta solo per le promo in corso
    expect(istanta.getAllKitPerGestioneLavorazione).toHaveBeenCalledTimes(1);
  });

  it('pianificazione: senza GDO tutte le GDO con il loro nome; un periodo non valido e\' rifiutato', async () => {
    await creaKitRuntime({ idGdo: await creaGdo('Conad'), nomePromo: 'Conad', statoPromo: 'VALIDA', validitaDal: giorno('2027-03-01'), validitaAl: giorno('2027-03-14') });
    await creaKitRuntime({ idGdo: await creaGdo('Coop'), nomePromo: 'Coop', statoPromo: 'VALIDA', validitaDal: giorno('2027-03-02'), validitaAl: giorno('2027-03-14') });

    const { promozioni } = await servizio().getPianificazione(MARZO, null, req);

    expect(promozioni.map(p => [p.nome, p.nomeGdo])).toEqual([['Conad', 'Conad'], ['Coop', 'Coop']]);
    await expect(servizio().getPianificazione({ dal: '2027-01-01', al: '2028-03-01' }, null, req)).rejects.toBeInstanceOf(BadRequestError);
  });
});
