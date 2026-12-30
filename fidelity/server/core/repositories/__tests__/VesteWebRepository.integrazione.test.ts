import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VERSIONE_LETTORE, type DubbioTitolo, type LetturaVeste } from '../../../../lib/sitoWeb/veste/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaGdo, creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import type { EstrattoVeste } from '../../http/olimpoVeste';
import { EdizioneWeb, GraficaWeb, ImmagineDellaVeste, RegiaWeb, VesteWeb } from '../../models';
import { improntaDelPdf } from '../../services/sitoWeb/offerteWeb';
import { elemento, pagina, SEGNO_TITOLO, titolo } from '../../services/sitoWeb/veste/__tests__/dati';
import {
  chiediLettura,
  contenutoImmagineVeste,
  graficheDellaGdo,
  isCerta,
  lasciaPresa,
  prendiProssimo,
  pulisciVesti,
  rendiCerta,
  rimettiDaLeggere,
  rinnovaPresa,
  salvaGraficaScelta,
  salvaLettura,
  segnaConfermate,
  vesteLetta,
  vestiDaConfermare,
  vestiDeiKit,
  type LetturaDaSalvare,
  type NuovaGrafica,
  type Presa,
} from '../VesteWebRepository';

// La coda dei volantini da leggere, cio' che una lettura lascia e la pulizia, su PostgreSQL.
const OGGI = '2027-01-10';
const [ROSSA, VERDE, BLU] = ['00000000000000aa', '00000000000000bb', '00000000000000cc'];

const immagine = (impronta: string): EstrattoVeste => ({ impronta, larghezza: 1200, altezza: 400, contenuto: Buffer.from(`immagine ${impronta}`) });
const misure = (impronta: string) => ({ impronta, larghezza: 1200, altezza: 400 });

const lettura = ({ dubbi = [], scena = null, testata }: { dubbi?: DubbioTitolo[]; scena?: string | null; testata?: { grafica: string; impronta: string } } = {}): LetturaVeste => ({
  titolo: { riquadro: { x: 0.3, y: 0.3, w: 0.4, h: 0.12 }, elementi: [1], segni: [SEGNO_TITOLO], dubbi, immagine: misure(ROSSA), grafica: null },
  fondo: { tinta: '#ffee00', sfumatura: null, scena: scena === null ? null : misure(scena) },
  capitoli: testata
    ? [{ pagine: [2], tinta: null, testata: { riquadro: { x: 0, y: 0, w: 0.1, h: 0.1 }, elementi: [3], segni: ['90.bbbbbbbbbbbb'], pagina: 2, grafica: testata.grafica, immagine: misure(testata.impronta) } }]
    : [],
});

const daSalvare = (altro: Partial<LetturaDaSalvare> = {}): LetturaDaSalvare => ({
  lettura: lettura(), copertina: pagina(elemento(0), titolo(1)), nuoveImmagini: [immagine(ROSSA)], nuoveGrafiche: [], ...altro,
});

const nuovaGrafica = (altro: Partial<NuovaGrafica> = {}): NuovaGrafica => ({
  id: randomUUID(), ruolo: 'titolo', segni: [SEGNO_TITOLO], testo: 'Festa del gusto', improntaImmagine: ROSSA, confermataDa: null, ...altro,
});

describeConDatabase('veste dei volantini', () => {
  usaDatabase();

  let idGdo: string;

  beforeEach(async () => {
    await svuotaTabelle('edizioni_web', 'grafiche_web', 'immagini_veste', 'regie_web', 'vesti_web', 'files_runtime', 'runtime_kit', 'promo', 'aree', 'canali', 'utenti', 'gdo');
    idGdo = await creaGdo('GDO di prova');
  });

  const esegui = (sql: string, replacements: Record<string, unknown> = {}) => sequelize.query(sql, { replacements });

  /** Un volantino con il suo PDF; di una promozione che finisce il 18 gennaio. */
  const volantino = async (idPdf: string | null, opzioni: Parameters<typeof creaKitRuntime>[0] = {}): Promise<KitDiProva> => {
    const kit = await creaKitRuntime({
      idGdo, validitaDal: new Date('2027-01-04T23:00:00Z'), validitaAl: new Date('2027-01-17T23:00:00Z'), ...opzioni,
    });
    if (idPdf) await creaFile({ nome: 'volantino.pdf', tipoExportCodice: 'VOL', idRuntime: kit.idRuntime, idOlimpoCloud: idPdf, mime: 'application/pdf' });
    return kit;
  };

  const prendi = async (): Promise<Presa> => {
    const presa = await prendiProssimo(idGdo, OGGI);
    if (!presa) throw new Error('Nessun volantino da leggere');
    return presa;
  };
  const riga = (kit: KitDiProva, idPdf: string) => VesteWeb.findOne({ where: { id_runtime_kit: kit.idRuntime, impronta_pdf: improntaDelPdf(idPdf) }, raw: true });
  const leggi = async (altro: Partial<LetturaDaSalvare> = {}): Promise<Presa> => {
    const presa = await prendi();
    expect(await salvaLettura(idGdo, presa, daSalvare(altro))).toBe(true);
    return presa;
  };
  /** Il volantino va sul sito con questo PDF. */
  const pubblica = (kit: KitDiProva, versione: number, idPdf: string) => EdizioneWeb.create({
    id_runtime_kit: kit.idRuntime, versione, id_gdo: idGdo, id_promo: kit.idPromo, id_canale: kit.idCanale, id_area: kit.idArea, origine: 'pubblicazione',
    contenuto: { formato: 1, insegna: 'Superstore', area: 'Toscana', improntaPdf: improntaDelPdf(idPdf), proporzioni: [], offerte: [] },
    privato: { idPdf, chiavi: {}, semaforo: { colore: 'verde' } }, impronta: `impronta-${versione}`,
  });
  const esporta = (idPdf: string) => esegui('UPDATE files_runtime SET id_olimpo_cloud = :idPdf', { idPdf });
  const creaUtente = async (): Promise<string> => {
    const id = randomUUID();
    await esegui(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat) VALUES (:id, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { id, email: `${id}@esempio.it` },
    );
    return id;
  };
  const invecchia = (tabella: 'immagini_veste' | 'grafiche_web') => esegui(`UPDATE ${tabella} SET creata_il = now() - INTERVAL '2 days'`);

  describe('la coda', () => {
    it('prende un volantino con il suo PDF, anche non pubblicato, e lo segna in lettura', async () => {
      const kit = await volantino('PDF-uno', { statoLavorazione: 'IN_REVISIONE' });
      const presa = await prendi();
      // L'impronta calcolata nel database e' quella del sito
      expect(presa).toEqual({ idKit: kit.idRuntime, improntaPdf: improntaDelPdf('PDF-uno'), tentativi: 0, motivo: null, presaIl: expect.any(Date) });
      expect(await riga(kit, 'PDF-uno')).toMatchObject({ stato: 'in-lettura', id_gdo: idGdo, versione_lettore: VERSIONE_LETTORE, lettura: null });
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
    });

    it('non prende chi non va sul sito o non ha un PDF', async () => {
      const [storico, spento] = [await volantino('storico'), await volantino('spento')];
      await esegui('UPDATE runtime_kit SET import_storico = \'{"origine":"prova"}\'::jsonb WHERE id = :id', { id: storico.idRuntime });
      await esegui('UPDATE runtime_kit SET stato = \'DISATTIVO\' WHERE id = :id', { id: spento.idRuntime });
      const [insieme, zona] = [await volantino('insieme'), await volantino('zona')];
      const membri = 'CAST(ARRAY[uuid_generate_v4(), uuid_generate_v4()] AS uuid[])';
      await esegui(`UPDATE canali SET membri_canali = ${membri} WHERE id_canali = :id`, { id: insieme.idCanale });
      await esegui(`UPDATE aree SET membri_aree = ${membri} WHERE id_aree = :id`, { id: zona.idArea });
      await volantino(null);
      await volantino('eliminato', { statoLavorazione: 'ELIMINATO' });
      await volantino('promo-eliminata', { statoPromo: 'ELIMINATA' });
      await volantino('finita', { validitaAl: new Date('2027-01-08T23:00:00Z') });
      await volantino('altra-gdo', { idGdo: await creaGdo('Altra GDO') });
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
      expect(await VesteWeb.count()).toBe(0);

      // Senza import_storico, anche con il null di JSON, e l'ultimo giorno si legge ancora
      const buono = await volantino('buono');
      await esegui('UPDATE runtime_kit SET import_storico = \'null\'::jsonb WHERE id = :id', { id: buono.idRuntime });
      expect(await prendiProssimo(idGdo, '2027-01-19')).toBeNull();
      expect(await prendiProssimo(idGdo, '2027-01-18')).toMatchObject({ idKit: buono.idRuntime });
    });

    it('prima chi comincia prima, e chi ha gia\' una lettura per ultimo', async () => {
      const dopo = await volantino('dopo', { validitaDal: new Date('2027-01-11T23:00:00Z') });
      const prima = await volantino('prima');
      await leggi();
      expect((await riga(prima, 'prima'))?.stato).toBe('certa');
      // Una versione nuova del lettore: si rifa', ma dopo chi non ha ancora niente
      await esegui('UPDATE vesti_web SET versione_lettore = 0, tentativi = 2');
      expect((await leggi()).idKit).toBe(dopo.idRuntime);
      const rifatta = await prendi();
      expect(rifatta).toMatchObject({ idKit: prima.idRuntime, tentativi: 0 });
      expect(await riga(prima, 'prima')).toMatchObject({ stato: 'in-lettura', versione_lettore: VERSIONE_LETTORE, lettura: lettura() });
    });

    it('con due processi insieme il volantino lo prende uno solo, e se ne legge uno alla volta', async () => {
      await volantino('uno');
      await volantino('due');
      const prese = await Promise.all(Array.from({ length: 6 }, () => prendiProssimo(idGdo, OGGI)));
      expect(prese.filter(presa => presa !== null)).toHaveLength(1);
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
    });

    it('un processo caduto a meta\': scaduta la presa si riprende, e conta come un tentativo', async () => {
      const kit = await volantino('uno');
      const caduta = await prendi();
      await esegui('UPDATE vesti_web SET presa_il = presa_il - INTERVAL \'4 minutes\'');
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
      await esegui('UPDATE vesti_web SET presa_il = presa_il - INTERVAL \'2 minutes\'');

      const ripresa = await prendi();
      expect(ripresa).toMatchObject({ idKit: kit.idRuntime, tentativi: 1 });
      // Se quello di prima era solo lento, non scrive piu' niente
      expect(await rinnovaPresa(caduta)).toBeNull();
      expect(await salvaLettura(idGdo, caduta, daSalvare())).toBe(false);
      await lasciaPresa(caduta, { stato: 'non-letta', tentativi: 3, riprovaDal: null, motivo: 'No' });
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'in-lettura', motivo: null });
      expect(await ImmagineDellaVeste.count()).toBe(0);
      expect(await salvaLettura(idGdo, ripresa, daSalvare())).toBe(true);
    });

    it('il rinnovo sostituisce la presa', async () => {
      await volantino('uno');
      const prima = await prendi();
      await esegui('UPDATE vesti_web SET presa_il = presa_il - INTERVAL \'1 minute\'');
      const vecchia = { ...prima, presaIl: new Date(prima.presaIl.getTime() - 60_000) };
      const rinnovata = await rinnovaPresa(vecchia);
      expect(rinnovata?.presaIl.getTime()).toBeGreaterThan(vecchia.presaIl.getTime());
      expect(await rinnovaPresa(vecchia)).toBeNull();
      expect(await rinnovaPresa(rinnovata!)).not.toBeNull();
    });

    it('chi si rimanda torna solo dopo la sua ora; chi non si legge non torna', async () => {
      const kit = await volantino('uno');
      await lasciaPresa(await prendi(), { stato: 'da-leggere', tentativi: 1, riprovaDal: new Date(Date.now() + 60_000), motivo: null });
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
      await esegui('UPDATE vesti_web SET riprova_dal = now() - INTERVAL \'1 second\'');
      const ripresa = await prendi();
      expect(ripresa.tentativi).toBe(1);

      await lasciaPresa(ripresa, { stato: 'non-letta', tentativi: 3, riprovaDal: null, motivo: 'Il PDF del volantino non si trova in Olimpo.' });
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'non-letta', tentativi: 3, presa_il: null, motivo: 'Il PDF del volantino non si trova in Olimpo.' });
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();

      // Solo la sua GDO lo rimette in coda
      await rimettiDaLeggere(randomUUID(), ripresa);
      expect(await prendiProssimo(idGdo, OGGI)).toBeNull();
      await rimettiDaLeggere(idGdo, ripresa);
      expect(await prendi()).toMatchObject({ idKit: kit.idRuntime, tentativi: 0 });
    });

    it('fra i soli richiesti prende anche chi e\' finito o viene dallo storico, e nessun altro', async () => {
      await volantino('mai-chiesto');
      const finito = await volantino('finito', { validitaAl: new Date('2026-09-08T22:00:00Z') });
      await esegui('UPDATE runtime_kit SET import_storico = \'{"origine":"prova"}\'::jsonb WHERE id = :id', { id: finito.idRuntime });
      const eliminato = await volantino('eliminato', { statoLavorazione: 'ELIMINATO' });
      expect(await prendiProssimo(idGdo, OGGI, true)).toBeNull();

      await chiediLettura(idGdo, { idKit: eliminato.idRuntime, improntaPdf: improntaDelPdf('eliminato') });
      const chiesto = { idKit: finito.idRuntime, improntaPdf: improntaDelPdf('finito') };
      await chiediLettura(idGdo, chiesto);
      const presa = await prendiProssimo(idGdo, OGGI, true);
      expect(presa).toMatchObject({ ...chiesto, tentativi: 0 });
      await salvaLettura(idGdo, presa!, daSalvare());

      // Riaprirlo non lo rimette in coda, e a sito acceso un volantino finito non si legge piu'
      await chiediLettura(idGdo, chiesto);
      expect(await riga(finito, 'finito')).toMatchObject({ stato: 'certa' });
      expect(await prendiProssimo(idGdo, OGGI, true)).toBeNull();
      await rimettiDaLeggere(idGdo, chiesto);
      expect(await prendi()).toMatchObject({ improntaPdf: improntaDelPdf('mai-chiesto') });
    });

    it('un PDF nuovo e\' un\'altra lettura', async () => {
      const kit = await volantino('uno');
      await leggi();
      await esporta('due');
      expect(await prendi()).toMatchObject({ idKit: kit.idRuntime, improntaPdf: improntaDelPdf('due') });
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'certa' });
    });
  });

  describe('la lettura salvata', () => {
    it('lascia veste, immagini e grafiche insieme', async () => {
      const kit = await volantino('uno');
      const testata = nuovaGrafica({ ruolo: 'testata', testo: null, improntaImmagine: VERDE });
      const letto = daSalvare({
        lettura: lettura({ dubbi: ['cifre'], scena: BLU, testata: { grafica: testata.id, impronta: VERDE } }),
        nuoveImmagini: [immagine(ROSSA), immagine(VERDE), immagine(BLU)], nuoveGrafiche: [testata],
      });
      const presa = await leggi(letto);

      expect(await riga(kit, 'uno')).toMatchObject({
        stato: 'da-confermare', tentativi: 0, presa_il: null, letta_il: expect.any(Date), lettura: letto.lettura, copertina: letto.copertina, immagini: [ROSSA, BLU, VERDE],
      });
      expect(await contenutoImmagineVeste(idGdo, VERDE)).toEqual(immagine(VERDE).contenuto);
      expect(await contenutoImmagineVeste(randomUUID(), VERDE)).toBeNull();
      expect(await graficheDellaGdo(idGdo)).toEqual([{ id: testata.id, ruolo: 'testata', segni: testata.segni, testo: null, confermata: false, immagine: misure(VERDE) }]);
      expect(await vesteLetta(idGdo, presa)).toEqual({ lettura: letto.lettura, copertina: letto.copertina, lettaIl: expect.any(Date) });
      expect(await vesteLetta(randomUUID(), presa)).toBeNull();
    });

    it('la stessa immagine in due volantini e\' una riga sola', async () => {
      await volantino('uno');
      await volantino('due');
      await leggi();
      await invecchia('immagini_veste');
      await leggi();
      const righe = await ImmagineDellaVeste.findAll({ raw: true });
      expect(righe).toHaveLength(1);
      // Torna in uso: la pulizia di oggi non la tocca
      expect(Date.now() - righe[0].creata_il.getTime()).toBeLessThan(60_000);
    });

    it('se una grafica non si salva non resta niente a meta\'', async () => {
      const kit = await volantino('uno');
      const doppia = nuovaGrafica();
      await expect(salvaLettura(idGdo, await prendi(), daSalvare({ nuoveGrafiche: [doppia, doppia] }))).rejects.toThrow();
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'in-lettura', lettura: null });
      expect(await ImmagineDellaVeste.count()).toBe(0);
    });

    it('un kit eliminato durante la lettura non da\' errore', async () => {
      const kit = await volantino('uno');
      const presa = await prendi();
      await esegui('DELETE FROM runtime_kit WHERE id = :id', { id: kit.idRuntime });
      expect(await rinnovaPresa(presa)).toBeNull();
      expect(await salvaLettura(idGdo, presa, daSalvare())).toBe(false);
    });
  });

  describe('le vesti per sito e regia', () => {
    it('finche\' il PDF nuovo non e\' letto vale la lettura di quello di prima, che era sul sito', async () => {
      const kit = await volantino('uno');
      await pubblica(kit, 1, 'uno');
      await leggi();
      const [prima, seconda] = [improntaDelPdf('uno'), improntaDelPdf('due')];
      const chiedi = async (improntaPdf: string, conCopertina = false) =>
        (await vestiDeiKit([{ idKit: kit.idRuntime, improntaPdf }], { conCopertina })).get(kit.idRuntime);

      expect(await chiedi(prima)).toEqual({ stato: 'certa', motivo: null, letta: { certa: true, lettura: lettura(), copertina: null, improntaPdf: prima } });
      expect((await chiedi(prima, true))?.letta?.copertina).toEqual(daSalvare().copertina);
      expect(await chiedi(seconda)).toMatchObject({ stato: 'da-leggere', letta: { certa: true, improntaPdf: prima } });

      await esporta('due');
      const presa = await prendi();
      expect(await chiedi(seconda)).toMatchObject({ stato: 'in-lettura', letta: { improntaPdf: prima } });
      await lasciaPresa(presa, { stato: 'non-letta', tentativi: 3, riprovaDal: null, motivo: 'La prima pagina del PDF non si riesce a leggere.' });
      expect(await chiedi(seconda)).toMatchObject({ stato: 'non-letta', motivo: 'La prima pagina del PDF non si riesce a leggere.', letta: { improntaPdf: prima } });

      await rimettiDaLeggere(idGdo, presa);
      await leggi({ lettura: lettura({ dubbi: ['box'] }) });
      expect(await chiedi(seconda)).toMatchObject({ stato: 'da-confermare', letta: { certa: false, improntaPdf: seconda } });
    });

    it('la lettura di un PDF riesportato e mai pubblicato non esce: vale solo per chi chiede proprio quello', async () => {
      const kit = await volantino('sul-sito');
      await pubblica(kit, 1, 'sul-sito');
      await esporta('riesportato');
      await leggi();
      const chiedi = async (idPdf: string) => (await vestiDeiKit([{ idKit: kit.idRuntime, improntaPdf: improntaDelPdf(idPdf) }], { conCopertina: true })).get(kit.idRuntime);

      expect(await chiedi('sul-sito')).toEqual({ stato: 'da-leggere', motivo: null, letta: null });
      expect((await chiedi('riesportato'))?.letta?.improntaPdf).toBe(improntaDelPdf('riesportato'));
      // Un'edizione di un altro kit con lo stesso PDF non basta
      await pubblica(await volantino('riesportato'), 1, 'riesportato');
      expect((await chiedi('sul-sito'))?.letta).toBeNull();
      await pubblica(kit, 2, 'riesportato');
      expect((await chiedi('sul-sito'))?.letta?.improntaPdf).toBe(improntaDelPdf('riesportato'));
    });

    it('fra piu\' PDF andati sul sito vale l\'ultimo pubblicato, non l\'ultimo letto', async () => {
      const kit = await volantino('uno');
      for (const idPdf of ['uno', 'due', 'tre']) {
        await esporta(idPdf);
        await leggi();
      }
      await esegui('UPDATE vesti_web SET letta_il = now() + INTERVAL \'1 hour\' WHERE impronta_pdf = :impronta', { impronta: improntaDelPdf('uno') });
      await pubblica(kit, 1, 'uno');
      await pubblica(kit, 2, 'due');
      const letta = async () => (await vestiDeiKit([{ idKit: kit.idRuntime, improntaPdf: improntaDelPdf('quattro') }])).get(kit.idRuntime)?.letta;
      expect((await letta())?.improntaPdf).toBe(improntaDelPdf('due'));
    });

    it('con la lettura del PDF chiesto non guarda le edizioni, che pesano', async () => {
      const kit = await volantino('uno');
      await pubblica(kit, 1, 'uno');
      await leggi();
      const query = vi.spyOn(sequelize, 'query');
      /** Quante volte il piano ha letto edizioni_web. */
      const lettureEdizioni = async (idPdf: string): Promise<number> => {
        query.mockClear();
        await vestiDeiKit([{ idKit: kit.idRuntime, improntaPdf: improntaDelPdf(idPdf) }]);
        const [sql, opzioni] = query.mock.calls[0];
        const [{ 'QUERY PLAN': piano }] = await sequelize.query<{ 'QUERY PLAN': unknown }>(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql as string}`, {
          type: QueryTypes.SELECT, replacements: opzioni?.replacements,
        });
        const volte = [...JSON.stringify(piano).matchAll(/"Relation Name":"edizioni_web"[^{}]*?"Actual Loops":(\d+)/g)].map(([, giri]) => Number(giri));
        expect(volte).toHaveLength(1);
        return volte[0];
      };
      expect(await lettureEdizioni('uno')).toBe(0);
      expect(await lettureEdizioni('due')).toBe(1);
    });

    it('chi non ha righe non compare; un id che non e\' un kit non rompe niente', async () => {
      const kit = await volantino('uno');
      expect(await vestiDeiKit([])).toEqual(new Map());
      expect(await vestiDeiKit([{ idKit: kit.idRuntime, improntaPdf: improntaDelPdf('uno') }, { idKit: 'x', improntaPdf: '' }])).toEqual(new Map());
      await prendi();
      expect((await vestiDeiKit([{ idKit: kit.idRuntime.toUpperCase(), improntaPdf: improntaDelPdf('uno') }])).get(kit.idRuntime)).toEqual({ stato: 'in-lettura', motivo: null, letta: null });
    });
  });

  describe('grafiche', () => {
    it('prima le confermate; un elenco vuoto non le chiede tutte; ogni GDO ha le sue', async () => {
      const idUtente = await creaUtente();
      const [nuova, confermata] = [nuovaGrafica({ testo: null }), nuovaGrafica({ confermataDa: idUtente })];
      await salvaGraficaScelta(idGdo, confermata, immagine(ROSSA), OGGI);
      await salvaGraficaScelta(idGdo, nuova, immagine(VERDE), OGGI);
      expect((await graficheDellaGdo(idGdo)).map(({ id, confermata: si }) => [id, si])).toEqual([[confermata.id, true], [nuova.id, false]]);
      expect((await graficheDellaGdo(idGdo, [nuova.id, 'x'])).map(({ id }) => id)).toEqual([nuova.id]);
      expect(await graficheDellaGdo(idGdo, [])).toEqual([]);
      expect(await graficheDellaGdo(await creaGdo('Altra GDO'))).toEqual([]);

      await esegui('DELETE FROM immagini_veste WHERE impronta = :impronta', { impronta: ROSSA });
      expect((await graficheDellaGdo(idGdo, [confermata.id]))[0].immagine).toBeNull();
    });

    it('la conferma segna chi e quando una volta sola, e il testo solo se c\'e\'', async () => {
      const [primo, secondo] = [await creaUtente(), await creaUtente()];
      const grafica = nuovaGrafica();
      await salvaGraficaScelta(idGdo, grafica, immagine(ROSSA), OGGI);
      const conferma = (gdo: string, testo: string | null, chi: string) =>
        sequelize.transaction(transaction => segnaConfermate(gdo, [{ id: grafica.id, testo }, { id: 'x', testo: null }], chi, transaction));
      const adesso = () => GraficaWeb.findByPk(grafica.id, { raw: true });

      await conferma(await creaGdo('Altra GDO'), 'Altro', secondo);
      expect(await adesso()).toMatchObject({ confermata_il: null, testo: 'Festa del gusto' });
      await conferma(idGdo, null, primo);
      const confermata = await adesso();
      expect(confermata).toMatchObject({ confermata_il: expect.any(Date), confermata_da: primo, testo: 'Festa del gusto' });
      await conferma(idGdo, 'Festa dei sapori', secondo);
      expect(await adesso()).toEqual({ ...confermata, testo: 'Festa dei sapori' });

      // Annullata con la transazione di Pubblica
      await expect(sequelize.transaction(async transaction => {
        await segnaConfermate(idGdo, [{ id: grafica.id, testo: 'Mai' }], primo, transaction);
        throw new Error('Pubblica non riuscita');
      })).rejects.toThrow('Pubblica');
      expect((await adesso())?.testo).toBe('Festa dei sapori');
    });

    it('un riquadro di servizio rimette da leggere solo i volantini da confermare che lo hanno in copertina', async () => {
      const idUtente = await creaUtente();
      const kit = {
        conRiquadro: await volantino('con'), senza: await volantino('senza'), certo: await volantino('certo'),
        finito: await volantino('finito'),
      };
      const copertine = new Map([[kit.senza.idRuntime, pagina(titolo(1))]]);
      const conServizio = pagina(elemento(0, { segno: '70.eeeeeeeeeeee', tratti: 70 }), titolo(1));
      for (let i = 0; i < 4; i += 1) {
        const presa = await prendi();
        await salvaLettura(idGdo, presa, daSalvare({ lettura: lettura({ dubbi: presa.idKit === kit.certo.idRuntime ? [] : ['box'] }), copertina: copertine.get(presa.idKit) ?? conServizio }));
      }
      await esegui('UPDATE promo SET validita_al = \'2027-01-08T23:00:00Z\' WHERE id_promo = :idPromo', { idPromo: kit.finito.idPromo });

      await salvaGraficaScelta(idGdo, nuovaGrafica({ ruolo: 'servizio', segni: ['70.eeeeeeeeeeee', '80.ffffffffffff'], confermataDa: idUtente }), immagine(VERDE), OGGI);
      const stati = async () => Object.fromEntries(await Promise.all(
        Object.entries(kit).map(async ([nome, { idRuntime }]) => [nome, (await VesteWeb.findOne({ where: { id_runtime_kit: idRuntime }, raw: true }))?.stato]),
      ));
      expect(await stati()).toEqual({ conRiquadro: 'da-leggere', senza: 'da-confermare', certo: 'certa', finito: 'da-confermare' });
      // Intanto la lettura che c'era resta in uso
      expect((await vestiDeiKit([{ idKit: kit.conRiquadro.idRuntime, improntaPdf: improntaDelPdf('con') }])).get(kit.conRiquadro.idRuntime)?.letta).not.toBeNull();
      expect((await prendi()).idKit).toBe(kit.conRiquadro.idRuntime);
    });
  });

  describe('volantini da confermare', () => {
    it('danno le sagome della copertina e diventano certi, se nessuno li ha riletti', async () => {
      const kit = await volantino('uno');
      const presa = await leggi({ lettura: lettura({ dubbi: ['box'] }) });
      const { idKit, improntaPdf } = presa;
      // Gli elementi senza sagoma non danno un null
      expect(await vestiDaConfermare(idGdo, OGGI)).toEqual([{ idKit, improntaPdf, segni: [SEGNO_TITOLO] }]);
      expect(await vestiDaConfermare(idGdo, OGGI, presa)).toHaveLength(1);
      expect(await vestiDaConfermare(idGdo, OGGI, { idKit, improntaPdf: 'altra' })).toEqual([]);
      expect(await vestiDaConfermare(idGdo, '2027-01-19')).toEqual([]);

      const letta = (await vesteLetta(idGdo, presa))!;
      const certa: LetturaVeste = { ...letta.lettura, titolo: { ...letta.lettura.titolo!, dubbi: [], immagine: misure(VERDE), grafica: randomUUID() } };
      expect([isCerta(letta.lettura), isCerta(certa)]).toEqual([false, true]);
      await rendiCerta(presa, new Date(letta.lettaIl.getTime() - 1), certa);
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'da-confermare' });
      await rendiCerta(presa, letta.lettaIl, certa);
      expect(await riga(kit, 'uno')).toMatchObject({ stato: 'certa', lettura: certa, immagini: [VERDE] });
      expect(await vestiDaConfermare(idGdo, OGGI)).toEqual([]);
    });
  });

  describe('la pulizia', () => {
    const finitaIl = (kit: KitDiProva, giorno: string) =>
      esegui('UPDATE promo SET validita_al = CAST(:giorno AS timestamptz) WHERE id_promo = :idPromo', { giorno: `${giorno}T11:00:00Z`, idPromo: kit.idPromo });
    const impronte = async () => (await ImmagineDellaVeste.findAll({ raw: true })).map(({ impronta }) => impronta).sort();

    it('le letture restano novanta giorni dopo la fine della promozione, poi vanno via con le loro immagini', async () => {
      const kit = await volantino('uno');
      await leggi();
      await invecchia('immagini_veste');
      await finitaIl(kit, '2026-10-12');
      expect(await pulisciVesti(idGdo, OGGI)).toEqual({ letture: 0, grafiche: 0, immagini: 0 });
      expect(await pulisciVesti(await creaGdo('Altra GDO'), '2027-06-01')).toEqual({ letture: 0, grafiche: 0, immagini: 0 });
      expect(await pulisciVesti(idGdo, '2027-01-11')).toEqual({ letture: 1, grafiche: 0, immagini: 1 });
      expect(await VesteWeb.count()).toBe(0);
    });

    it('la lettura di un PDF sostituito va via prima, ma solo a promozione finita', async () => {
      const kit = await volantino('uno');
      await leggi();
      await esporta('due');
      const seconda = await prendi();
      // Il sito mostra ancora la prima: quella nuova non c'e'
      await finitaIl(kit, '2026-12-20');
      expect((await pulisciVesti(idGdo, OGGI)).letture).toBe(0);

      await salvaLettura(idGdo, seconda, daSalvare({ lettura: { ...lettura(), titolo: null, fondo: { tinta: '#112233', sfumatura: null, scena: misure(BLU) } }, nuoveImmagini: [immagine(BLU)] }));
      await finitaIl(kit, '2027-01-17');
      expect((await pulisciVesti(idGdo, OGGI)).letture).toBe(0);
      await finitaIl(kit, '2027-01-04');
      expect((await pulisciVesti(idGdo, OGGI)).letture).toBe(0);
      await finitaIl(kit, '2027-01-02');
      await invecchia('immagini_veste');
      expect(await pulisciVesti(idGdo, OGGI)).toEqual({ letture: 1, grafiche: 0, immagini: 1 });
      expect(await riga(kit, 'due')).not.toBeNull();
      expect(await impronte()).toEqual([BLU]);
    });

    it('un\'immagine resta finche\' una lettura o una grafica la usa, e per tutto il primo giorno', async () => {
      await volantino('uno');
      await leggi({ nuoveImmagini: [immagine(ROSSA), immagine(VERDE)] });
      await salvaGraficaScelta(idGdo, nuovaGrafica({ improntaImmagine: BLU }), immagine(BLU), OGGI);
      expect((await pulisciVesti(idGdo, OGGI)).immagini).toBe(0);
      await invecchia('immagini_veste');
      expect(await pulisciVesti(idGdo, OGGI)).toEqual({ letture: 0, grafiche: 0, immagini: 1 });
      expect(await impronte()).toEqual([ROSSA, BLU].sort());
    });

    it('titoli e riquadri mai confermati vanno via come le testate, se nessuna regia li nomina', async () => {
      const crea = async (altro: Partial<NuovaGrafica>) => {
        const grafica = nuovaGrafica({ improntaImmagine: VERDE, ...altro });
        await salvaGraficaScelta(idGdo, grafica, immagine(grafica.improntaImmagine), OGGI);
        return grafica.id;
      };
      const [inBozza, pubblicato, confermato] = [await crea({}), await crea({}), await crea({ confermataDa: await creaUtente() })];
      await crea({ improntaImmagine: BLU });
      await crea({ ruolo: 'servizio', improntaImmagine: BLU });
      const titoloScelto = (grafica: string) => ({ titolo: { tipo: 'grafica', grafica } }) as never;
      await RegiaWeb.create({ id_gdo: idGdo, id_promo: 'promo-1', id_canale: randomUUID(), id_formato: randomUUID(), bozza: titoloScelto(inBozza), pubblicata: titoloScelto(pubblicato) });

      expect((await pulisciVesti(idGdo, OGGI)).grafiche).toBe(0);
      await Promise.all([invecchia('grafiche_web'), invecchia('immagini_veste')]);
      expect(await pulisciVesti(idGdo, OGGI)).toEqual({ letture: 0, grafiche: 2, immagini: 1 });
      expect((await graficheDellaGdo(idGdo)).map(({ id }) => id).sort()).toEqual([inBozza, pubblicato, confermato].sort());
    });

    it('una testata mai confermata va via quando nessuna lettura ne\' regia la nomina', async () => {
      const idUtente = await creaUtente();
      const crea = async (altro: Partial<NuovaGrafica>) => {
        const grafica = nuovaGrafica({ ruolo: 'testata', testo: null, improntaImmagine: VERDE, ...altro });
        await salvaGraficaScelta(idGdo, grafica, immagine(grafica.improntaImmagine), OGGI);
        return grafica.id;
      };
      const [letta, inRegia, confermata] = [await crea({}), await crea({}), await crea({ confermataDa: idUtente })];
      const libera = await crea({ improntaImmagine: BLU });
      await volantino('uno');
      await leggi({ lettura: lettura({ testata: { grafica: letta, impronta: VERDE } }) });
      await RegiaWeb.create({ id_gdo: idGdo, id_promo: 'promo-1', id_canale: randomUUID(), id_formato: randomUUID(), bozza: null, pubblicata: { capitoli: [{ grafica: inRegia }] } as never });

      expect((await pulisciVesti(idGdo, OGGI)).grafiche).toBe(0);
      await Promise.all([invecchia('grafiche_web'), invecchia('immagini_veste')]);
      expect(await pulisciVesti(idGdo, OGGI)).toEqual({ letture: 0, grafiche: 1, immagini: 1 });
      const rimaste = await sequelize.query<{ id: string }>('SELECT id::text AS id FROM grafiche_web', { type: QueryTypes.SELECT });
      expect(rimaste.map(({ id }) => id).sort()).toEqual([letta, inRegia, confermata].sort());
      expect(rimaste.map(({ id }) => id)).not.toContain(libera);
    });
  });
});
