import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ImpostazioniDaSalvare, OffertaPubblica, StileConLogo } from '../../../../../lib/sitoWeb/tipi';
import { STILE_PREDEFINITO } from '../../../../../lib/sitoWeb/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, type KitDiProva } from '../../../../__tests__/integrazione/dati';
import type { IAgenziaLib } from '../../../agenzia_lib/types';
import { sequelize } from '../../../db/SequelizeConnector';
import type { IConfigService } from '../../../interfaces/IConfigService';
import { EdizioneWeb, RitoccoWeb, SitoWebGdo, VolantinoWeb } from '../../../models';
import type { IImpostazioniGdoRepository } from '../../../repositories/ImpostazioniGdoRepository';
import { EdizioneWebService } from '../EdizioneWebService';
import { SitoWebService } from '../SitoWebService';

// La gestione del sito delle offerte su PostgreSQL: versioni con due salvataggi insieme, ritiro, ritocchi e
// indirizzi, letti dopo ogni scrittura. Le edizioni le legge il servizio vero; come nascono lo provano i suoi test.

const finti = vi.hoisted(() => ({ cliente: null as string | null }));
vi.mock('../../configPerGdo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  idGdoCliente: async () => finti.cliente,
}));

const TABELLE = ['edizioni_web', 'indirizzi_web', 'ritocchi_web', 'sito_web_gdo', 'volantini_web'];
const CONFLITTO = { httpStatus: 409 };
const NON_TROVATO = { httpStatus: 404 };

const offerta = (id: string): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [], prezzo: 2, prezzoIncerto: false, barrato: null, unita: 'pezzo',
  prezzoAlKg: null, sconto: null, punti: null, sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto: null, dal: null, al: null,
  posizioni: [{ pagina: 1, riquadro: null }], foto: [], haRitaglio: false,
});

const STILE: StileConLogo = { ...STILE_PREDEFINITO, marchio: '#004d40', logo: null, firma: null };

const impostazioni = (altro: Partial<ImpostazioniDaSalvare> = {}): ImpostazioniDaSalvare => ({
  versione: 0, referente: 'Anna Bianchi', dataAvvio: '2027-01-11', urlPubblico: 'https://offerte.esempio.it/',
  legale: { ragioneSociale: 'Mercati Uniti srl', privacy: 'Nessun dato raccolto.', note: '' }, ...altro,
});

// Per leggere le edizioni non servono ne' la configurazione degli insight ne' la libreria agenzia
const edizioni = new EdizioneWebService({} as IConfigService, {} as IImpostazioniGdoRepository, {} as IAgenziaLib);

describeConDatabase('gestione del sito web delle offerte', () => {
  usaDatabase();

  let kit: KitDiProva;
  let utente: string;
  const sito = new SitoWebService(edizioni, {} as IAgenziaLib);

  const improntaDiOggi = async (idKit: string) => (await edizioni.edizioniDeiKit([idKit])).get(idKit)?.impronta ?? '';

  /** Senza `impronta` l'edizione ha i dati di oggi. */
  const creaEdizione = async ({ idRuntime, idGdo, idPromo, idCanale, idArea }: KitDiProva, versione: number, chiavi: Record<string, string[]>, impronta?: string) =>
    EdizioneWeb.create({
      id_runtime_kit: idRuntime, versione, id_gdo: idGdo, id_promo: idPromo, id_canale: idCanale, id_area: idArea, origine: 'pubblicazione',
      impronta: impronta ?? await improntaDiOggi(idRuntime),
      contenuto: { formato: 1, insegna: 'Superstore', area: 'Toscana', improntaPdf: '0123456789abcdef', proporzioni: [], offerte: Object.keys(chiavi).map(offerta) },
      privato: { idPdf: 'pdf-di-prova', chiavi, semaforo: { colore: 'verde' } },
    });

  beforeEach(async () => {
    await svuotaTabelle(...TABELLE, 'combinazione_canale_area', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
    vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date'] });
    kit = await creaKitRuntime({ validitaDal: new Date('2027-01-04T23:00:00Z'), validitaAl: new Date('2027-01-17T23:00:00Z'), offsetVisibilita: 3 });
    finti.cliente = kit.idGdo;
    utente = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:utente, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { utente, email: `${utente}@esempio.it` } }
    );
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (uuid_generate_v4(), :idGdo, :idCanale, :idArea, 'ATTIVO', NOW(), NOW())`,
      { replacements: { ...kit } }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('le impostazioni salvate si rileggono; con la data nascono gli indirizzi e togliendola il sito si spegne', async () => {
    // Senza la data non nasce nessun indirizzo
    expect(await sito.salvaImpostazioni(kit.idGdo, impostazioni({ dataAvvio: null }), utente)).toMatchObject({ versione: 1, fase: 'spento' });
    expect((await sito.indirizzi(kit.idGdo)).indirizzi).toEqual([]);

    // La barra finale si puo' scrivere: il vincolo della tabella la rifiuterebbe
    expect(await sito.salvaImpostazioni(kit.idGdo, impostazioni({ versione: 1 }), utente))
      .toMatchObject({ versione: 2, fase: 'in-linea', dataAvvio: '2027-01-11', urlPubblico: 'https://offerte.esempio.it', nomeGdo: 'GDO di prova' });
    expect(await sito.indirizzi(kit.idGdo)).toMatchObject({
      fase: 'in-linea',
      indirizzi: [{
        percorso: 'superstore/toscana', url: 'https://offerte.esempio.it/offerte/superstore/toscana', insegna: { id: kit.idCanale, nome: 'Superstore' },
        area: { id: kit.idArea, nome: 'Toscana' }, volantino: null,
      }],
    });
    expect(await SitoWebGdo.findByPk(kit.idGdo, { raw: true })).toMatchObject({ aggiornato_da: utente, aggiornato_il: new Date('2027-01-11T09:00:00Z') });

    expect(await sito.salvaImpostazioni(kit.idGdo, impostazioni({ versione: 2, dataAvvio: '2027-01-12' }), utente)).toMatchObject({ fase: 'programmato' });
    expect(await sito.salvaImpostazioni(kit.idGdo, impostazioni({ versione: 3, dataAvvio: null }), utente)).toMatchObject({ fase: 'spento', dataAvvio: null });
    // Gli indirizzi stampati nei QR restano, e il percorso cambiato e' quello che si legge
    const [{ id }] = (await sito.indirizzi(kit.idGdo)).indirizzi;
    expect((await sito.salvaPercorso(kit.idGdo, id, { percorso: 'super/toscana' })).indirizzi.map(({ percorso }) => percorso)).toEqual(['super/toscana']);
    await expect(sito.salvaPercorso(kit.idGdo, randomUUID(), { percorso: 'super/umbria' })).rejects.toMatchObject(NON_TROVATO);
  });

  it('due salvataggi insieme con la stessa versione: uno passa, l\'altro e\' un conflitto', async () => {
    const insieme = async (versione: number) => {
      const esiti = await Promise.allSettled([
        sito.salvaImpostazioni(kit.idGdo, impostazioni({ versione, dataAvvio: null }), utente),
        sito.salvaStile(kit.idGdo, { versione, stile: STILE }, utente),
      ]);
      const rifiutati = esiti.filter(esito => esito.status === 'rejected');
      expect(rifiutati).toHaveLength(1);
      expect(rifiutati[0].reason).toMatchObject(CONFLITTO);
      expect((await sito.impostazioni(kit.idGdo)).versione).toBe(versione + 1);
    };
    // La prima volta la riga non c'e', la seconda si aggiorna
    await insieme(0);
    await insieme(1);
  });

  it('elenca i kit pubblicati ancora validi, anche mai andati sul sito, e quelli con un\'edizione', async () => {
    await sito.salvaImpostazioni(kit.idGdo, impostazioni(), utente);
    const stessaPromo = { promo: kit, stessaCombinazioneDi: kit };
    const maiSulSito = await creaKitRuntime(stessaPromo);
    const datiNuovi = await creaKitRuntime(stessaPromo);
    const nonVolantino = await creaKitRuntime(stessaPromo);
    const inRevisione = await creaKitRuntime({ ...stessaPromo, statoLavorazione: 'IN_REVISIONE' });
    const inRevisioneConEdizione = await creaKitRuntime({ ...stessaPromo, statoLavorazione: 'IN_REVISIONE' });
    for (const { idRuntime } of [kit, maiSulSito, inRevisioneConEdizione]) await creaFile({ nome: 'volantino.pdf', idRuntime, tipoExportCodice: 'VOL', idOlimpoCloud: 'pdf-di-prova' });
    const finito = await creaKitRuntime({ stessaCombinazioneDi: kit, validitaAl: new Date('2027-01-10T22:59:59Z') });
    const diUnAltraGdo = await creaKitRuntime({ validitaAl: new Date('2027-01-17T23:00:00Z') });
    const eliminato = await creaKitRuntime({ ...stessaPromo, statoLavorazione: 'ELIMINATO' });
    const diPromoEliminata = await creaKitRuntime({ stessaCombinazioneDi: kit, statoPromo: 'ELIMINATA', validitaAl: new Date('2027-01-17T23:00:00Z') });
    await creaEdizione(kit, 1, { a: ['c-pane'] }, 'vecchia');
    await creaEdizione(kit, 2, { a: ['c-pane'], b: ['c-latte'] });
    for (const altro of [datiNuovi, inRevisioneConEdizione, finito, diUnAltraGdo, eliminato, diPromoEliminata]) await creaEdizione(altro, 1, { a: ['c-pane'] }, 'vecchia');

    const elenco = await sito.volantini(kit.idGdo);

    expect(new Map(elenco.map(({ idKit, stato, principale }) => [idKit, [stato, principale]]))).toEqual(new Map([
      [kit.idRuntime, ['online', true]],
      [maiSulSito.idRuntime, ['non-sul-sito', false]],
      [datiNuovi.idRuntime, ['dati-nuovi', false]],
      // Finche' non si ripubblica il sito non lo mostra
      [inRevisioneConEdizione.idRuntime, ['non-sul-sito', false]],
    ]));
    expect(elenco.find(({ idKit }) => idKit === inRevisioneConEdizione.idRuntime)?.nonAmmesso).toBe('Il kit non è pubblicato');
    for (const { idRuntime } of [inRevisione, nonVolantino]) expect(elenco.map(({ idKit }) => idKit)).not.toContain(idRuntime);
    expect(elenco.find(({ idKit }) => idKit === kit.idRuntime)).toEqual({
      idKit: kit.idRuntime, nome: 'Volantino, Superstore Toscana', promo: 'Promo di prova', dal: '2027-01-05', al: '2027-01-18', stato: 'online', impronta: await improntaDiOggi(kit.idRuntime),
      principale: true, href: `/offerte/superstore/toscana/dal-5-al-18-gennaio-${kit.idRuntime.slice(0, 8)}`, nonAmmesso: null, nomeSito: null, inEvidenza: false, ritiro: null,
      ritocchiOrfani: 0,
    });
    expect((await sito.indirizzi(kit.idGdo)).indirizzi[0].volantino).toEqual({ idKit: kit.idRuntime, nome: 'Dal 5 al 18 gennaio', dal: '2027-01-05', al: '2027-01-18' });
  });

  it('un kit con l\'area di una GDO e il canale di un\'altra non e\' di nessuna delle due', async () => {
    const conCanaleAltrui = await creaKitRuntime({ validitaAl: new Date('2027-01-17T23:00:00Z') });
    const conAreaAltrui = await creaKitRuntime({ validitaAl: new Date('2027-01-17T23:00:00Z') });
    await sequelize.query('UPDATE aree SET id_gdo_aree = :idGdo WHERE id_aree = :idArea', { replacements: { idGdo: kit.idGdo, idArea: conCanaleAltrui.idArea } });
    await sequelize.query('UPDATE canali SET id_gdo_canali = :idGdo WHERE id_canali = :idCanale', { replacements: { idGdo: kit.idGdo, idCanale: conAreaAltrui.idCanale } });
    for (const misto of [conCanaleAltrui, conAreaAltrui]) await creaEdizione(misto, 1, { a: ['c-pane'] });

    expect(await sito.volantini(kit.idGdo)).toEqual([]);
    for (const { idRuntime } of [conCanaleAltrui, conAreaAltrui]) {
      await expect(sito.modificaVolantino(kit.idGdo, idRuntime, { ritirato: true }, utente)).rejects.toMatchObject(NON_TROVATO);
    }
    expect(await VolantinoWeb.count()).toBe(0);
  });

  it('un volantino ritirato lascia il suo indirizzo e torna quando si rimette in linea; quello di un\'altra GDO non si tocca', async () => {
    const altro = await creaKitRuntime({ promo: kit, stessaCombinazioneDi: kit });
    const principale = async () => (await sito.volantini(kit.idGdo)).find(volantino => volantino.principale)?.idKit;
    const cambia = (corpo: unknown, idKit = kit.idRuntime) => sito.modificaVolantino(kit.idGdo, idKit, corpo, utente);
    // Vince chi ha piu' offerte nell'ultima edizione
    await creaEdizione(kit, 1, { a: ['c-pane'] });
    await creaEdizione(altro, 1, { a: ['c-pane'], b: ['c-latte'] });
    expect(await principale()).toBe(altro.idRuntime);
    await creaEdizione(kit, 2, { a: ['c-pane'], b: ['c-latte'], c: ['c-riso'] });
    expect(await principale()).toBe(kit.idRuntime);

    await cambia({ nomeSito: 'Speciale inverno' });
    expect(await cambia({ ritirato: true, motivo: 'Prezzo sbagliato' }))
      .toMatchObject({ stato: 'ritirato', nomeSito: 'Speciale inverno', ritiro: { il: '2027-01-11T09:00:00.000Z', motivo: 'Prezzo sbagliato' } });
    expect((await VolantinoWeb.findByPk(kit.idRuntime, { raw: true }))?.ritirato_da).toBe(utente);
    expect(await principale()).toBe(altro.idRuntime);

    expect(await cambia({ ritirato: false })).toMatchObject({ stato: 'online', nomeSito: 'Speciale inverno', ritiro: null, principale: true });
    // In evidenza vince su chi ha piu' offerte
    expect(await cambia({ inEvidenza: true }, altro.idRuntime)).toMatchObject({ inEvidenza: true, principale: true });

    const diUnAltraGdo = await creaKitRuntime({ validitaAl: new Date('2027-01-17T23:00:00Z') });
    await creaEdizione(diUnAltraGdo, 1, { a: ['c-pane'] });
    await expect(cambia({ ritirato: true }, diUnAltraGdo.idRuntime)).rejects.toMatchObject(NON_TROVATO);
    expect(await VolantinoWeb.count({ where: { id_runtime_kit: diUnAltraGdo.idRuntime } })).toBe(0);
  });

  it('i ritocchi si salvano e si tolgono insieme; quelli rimasti senza prodotto si contano e si tolgono', async () => {
    await creaEdizione(kit, 1, { a: ['c-pane'], b: ['c-latte'] });
    const salva = (corpo: unknown) => sito.salvaRitocchi(kit.idGdo, kit.idRuntime, corpo, utente);
    const evidenza = (chiave: string, valore: string) => ({ chiave, tipo: 'evidenza', valore });

    await salva({ salva: [evidenza('c-pane', '1'), evidenza('c-latte', '2'), { chiave: 'c-latte', tipo: 'nascondi', valore: null }], togli: [] });
    // Uno scambio di posizioni, con lo stesso ritocco ripetuto: vale l'ultimo
    await salva({
      salva: [evidenza('c-pane', '9'), evidenza('c-pane', '2'), evidenza('c-latte', '1'), { chiave: 'c-pane', tipo: 'nota', valore: "Pane dell'alba" }],
      togli: [{ chiave: 'c-latte', tipo: 'nascondi' }],
    });
    const { prodotti } = await sito.ritocchi(kit.idGdo, kit.idRuntime);
    expect(prodotti.map(({ chiave, ritocchi }) => [chiave, ritocchi])).toEqual([
      ['c-pane', [evidenza('c-pane', '2'), { chiave: 'c-pane', tipo: 'nota', valore: "Pane dell'alba" }]],
      ['c-latte', [evidenza('c-latte', '1')]],
    ]);
    expect(await RitoccoWeb.count({ where: { creato_da: utente } })).toBe(3);

    // Con l'edizione nuova il latte non c'e' piu'
    await creaEdizione(kit, 2, { a: ['c-pane'] });
    expect((await sito.volantini(kit.idGdo))[0].ritocchiOrfani).toBe(1);
    expect((await sito.ritocchi(kit.idGdo, kit.idRuntime)).orfani).toEqual([evidenza('c-latte', '1')]);
    expect((await salva({ salva: [], togli: [{ chiave: 'c-latte', tipo: 'evidenza' }] })).orfani).toEqual([]);
    expect((await sito.volantini(kit.idGdo))[0].ritocchiOrfani).toBe(0);
  });
});
