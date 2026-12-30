import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../../../../../lib/errors';
import {
  type Blocco,
  BLOCCHI_PREDEFINITI,
  type BlocchiFissi,
  CAPITOLO_SENZA_SCELTE,
  type ContenutoRegia,
  REGIA_VUOTA,
  type Regia,
  type VersioniRegia,
  VISIBILE_A_TUTTI,
} from '../../../../../lib/sitoWeb/regia/tipi';
import { problemaContenutoRegia } from '../../../../../lib/sitoWeb/regia/validatori';
import type { OffertaPubblica, StileConLogo } from '../../../../../lib/sitoWeb/tipi';
import { STILE_PREDEFINITO } from '../../../../../lib/sitoWeb/tipi';
import type { ElementiPagina, LetturaVeste } from '../../../../../lib/sitoWeb/veste/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaTipoExport, type KitDiProva } from '../../../../__tests__/integrazione/dati';
import type { IAgenziaLib } from '../../../agenzia_lib/types';
import { sequelize } from '../../../db/SequelizeConnector';
import type { IConfigService } from '../../../interfaces/IConfigService';
import type { IEdizioneWebService, KitLetto } from '../../../interfaces/IEdizioneWebService';
import { EdizioneWeb, VolantinoWeb } from '../../../models';
import { GraficaWeb } from '../../../models/grafiche_web';
import { ImmagineDellaVeste } from '../../../models/immagini_veste';
import { RegiaWeb } from '../../../models/regie_web';
import { SitoWebGdo } from '../../../models/sito_web_gdo';
import { VesteWeb } from '../../../models/vesti_web';
import type { IImpostazioniGdoRepository } from '../../../repositories/ImpostazioniGdoRepository';
import { regiePubblicate } from '../../../repositories/RegiaWebRepository';
import { paginaDelKit } from '../../../sitoPubblico/datiSito';
import { EdizioneWebService } from '../EdizioneWebService';
import { improntaDelPdf } from '../offerteWeb';
import { RegiaService } from '../RegiaService';
import { SitoWebService } from '../SitoWebService';
import { VesteService } from '../veste/VesteService';

// La regia su PostgreSQL: le due righe con le loro versioni, i salvataggi insieme, i formati separati, la
// conferma dei titoli nella stessa transazione e la linea del tempo. Veste, stile ed edizioni sono i servizi
// veri; i dati vivi di un kit sono finti: come si leggono lo provano i test di EdizioneWebService.

const finti = vi.hoisted(() => ({ cliente: null as string | null }));
vi.mock('../../configPerGdo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  idGdoCliente: async () => finti.cliente,
}));
vi.mock('../../../../ws-server', () => ({ emitToClients: vi.fn() }));
// Alla pagina in prova serve solo la libreria agenzia, qui senza uno stile suo
vi.mock('../../../di', () => ({ TYPES: {}, getService: () => ({}) }));

const TABELLE = ['regie_web', 'grafiche_web', 'immagini_veste', 'vesti_web', 'edizioni_web', 'indirizzi_web', 'ritocchi_web', 'sito_web_gdo', 'volantini_web'];
const CONFLITTO = { httpStatus: 409, code: 'SITO_WEB_VERSIONE_SUPERATA' };
const SPOSTATO = { httpStatus: 422, code: 'SITO_WEB_BLOCCO_SPOSTATO' };
const PDF = 'pdf-di-prova';
const SEGNO = '231.0123456789ab';
const STILE: StileConLogo = { ...STILE_PREDEFINITO, marchio: '#004d40', logo: null, firma: null };

const [MELE, PERE, VINO, BIRRA] = ['1', '2', '3', '4'].map(cifra => cifra.repeat(16));
const offerta = (id: string, pagina: number, reparto = 'Ortofrutta'): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [], prezzo: 2, prezzoIncerto: false, barrato: null, unita: 'pezzo',
  prezzoAlKg: null, sconto: null, punti: null, sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto, dal: null, al: null,
  posizioni: [{ pagina, riquadro: null }], foto: [], haRitaglio: false,
});

const riquadro = { x: 0.1, y: 0.1, w: 0.5, h: 0.2 };
const COPERTINA: ElementiPagina = {
  proporzione: 0.7, larghezza: 595, altezza: 842,
  elementi: [{ n: 1, tipo: 'forma', riquadro, colore: '#aa0000', sfumatura: null, opacita: 1, segno: SEGNO, tratti: 231, ritagliato: false, lettere: 0, cifre: false }],
};
const IMMAGINE = { impronta: 'a'.repeat(16), larghezza: 600, altezza: 200 };
const pezzo = { riquadro, elementi: [1], segni: [SEGNO] };
/** Una lettura con un titolo ancora da riconoscere e, se c'e', la testata delle pagine interne. */
const lettura = (testata: string | null = null): LetturaVeste => ({
  titolo: { ...pezzo, dubbi: ['altro-gruppo'], immagine: IMMAGINE, grafica: null },
  fondo: { tinta: '#aa0000', sfumatura: null, scena: null },
  capitoli: [{ pagine: [2], tinta: null, testata: testata === null ? null : { ...pezzo, pagina: 2, grafica: testata, immagine: IMMAGINE } }],
});

const con = (regia: Partial<Regia>, fissi: BlocchiFissi = BLOCCHI_PREDEFINITI): ContenutoRegia => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi });
const fissi = (testo: string): BlocchiFissi => ({
  formato: 2, blocchi: [{ posizione: 'inizio', blocco: { id: 'b-avviso', tipo: 'testo', titolo: 'Avviso', testo, visibilita: VISIBILE_A_TUTTI } }],
});

describeConDatabase('regia dei volantini', () => {
  usaDatabase();

  let kit: KitDiProva;
  let utente: string;
  const vive = new EdizioneWebService({} as IConfigService, {} as IImpostazioniGdoRepository, {} as IAgenziaLib);
  const leggibili = new Map<string, KitDiProva>();
  /** Le offerte di un kit; senza, le sole mele. */
  const offerteDelKit = new Map<string, OffertaPubblica[]>();
  const edizioni = {
    edizioniDeiKit: (idKit: readonly string[]) => vive.edizioniDeiKit(idKit),
    leggiKit: async (idKit: string, idGdo: string): Promise<KitLetto> => {
      const trovato = leggibili.get(idKit);
      if (trovato?.idGdo !== idGdo) throw new NotFoundError({ message: 'Kit non trovato.', entityType: 'runtime_kit', entityId: idKit });
      const { idPromo, idCanale, idArea, idFormato } = trovato;
      const offerte = offerteDelKit.get(idKit) ?? [offerta(MELE, 2)];
      return {
        idKit, idPromo, idCanale, idArea, idFormato, dal: '2027-01-05', al: '2027-01-18',
        contenuto: { formato: 1, insegna: 'Superstore', area: 'Toscana', improntaPdf: improntaDelPdf(PDF), proporzioni: [0.7, 0.7], offerte },
        privato: { idPdf: PDF, chiavi: Object.fromEntries(offerte.map(({ id }) => [id, [`c-${id}`]])), semaforo: { colore: 'verde' } },
      };
    },
  } as unknown as IEdizioneWebService;
  const regia = new RegiaService(edizioni, new VesteService(edizioni));
  const sito = new SitoWebService(edizioni, {} as IAgenziaLib);

  const leggibile = (nuovo: KitDiProva): KitDiProva => {
    leggibili.set(nuovo.idRuntime, nuovo);
    return nuovo;
  };
  const salva = (versioni: VersioniRegia, contenuto: ContenutoRegia, dove = kit) => regia.salvaBozza(kit.idGdo, dove.idRuntime, { versioni, ...contenuto }, utente);
  const pubblica = (versioni: VersioniRegia, dove = kit, conFissi = true) => regia.pubblica(kit.idGdo, dove.idRuntime, { versioni, fissi: conFissi }, utente);
  const ripristina = (versioni: VersioniRegia, dove = kit, conFissi = true) => regia.ripristina(kit.idGdo, dove.idRuntime, { versioni, fissi: conFissi }, utente);
  const apri = (dove = kit) => regia.apri(kit.idGdo, dove.idRuntime);
  const rigaSito = () => SitoWebGdo.findByPk(kit.idGdo, { raw: true });

  /** Un altro kit della stessa promozione: in un'altra area, o in un altro formato. */
  const altroKit = async (cambia: 'idArea' | 'idFormato'): Promise<KitDiProva> => {
    const nuovo = await creaKitRuntime({ idGdo: kit.idGdo, nomeFormato: 'Tascabile', statoPromo: 'ELIMINATA' });
    return leggibile(await creaKitRuntime({ promo: kit, stessaCombinazioneDi: { ...kit, [cambia]: nuovo[cambia] } }));
  };
  const conPdf = async (nuovo: KitDiProva, idPdf = PDF): Promise<KitDiProva> => {
    await creaFile({ nome: 'volantino.pdf', idRuntime: nuovo.idRuntime, tipoExportCodice: 'VOL', idOlimpoCloud: idPdf });
    return nuovo;
  };
  const creaGrafica = async (ruolo: 'titolo' | 'testata', testo: string | null, idGdo = kit.idGdo): Promise<string> => {
    const id = randomUUID();
    await ImmagineDellaVeste.findOrCreate({
      where: { id_gdo: idGdo, impronta: IMMAGINE.impronta }, defaults: { ...IMMAGINE, id_gdo: idGdo, contenuto: Buffer.from('immagine di prova') },
    });
    await GraficaWeb.create({ id, id_gdo: idGdo, ruolo, segni: [SEGNO], testo, impronta_immagine: IMMAGINE.impronta });
    return id;
  };
  /** Aprendo la regia a sito spento la riga c'e' gia', da leggere. */
  const creaVeste = ({ idRuntime, idGdo }: KitDiProva, letta: LetturaVeste) => VesteWeb.upsert({
    id_runtime_kit: idRuntime, impronta_pdf: improntaDelPdf(PDF), id_gdo: idGdo, stato: 'da-confermare', lettura: letta, copertina: COPERTINA, versione_lettore: 1,
    letta_il: new Date('2027-01-04T10:00:00Z'),
  });
  /** Una regia pubblicata che nascondeva la frutta, scritta male da qualcuno nel database. */
  const creaRovinata = async (): Promise<unknown> => {
    const rovinata = { formato: 1, capitoli: { 'r-ortofrutta-1': { nascosto: true } }, blocchi: [], ordine: [], aree: null };
    await sequelize.query(
      `INSERT INTO regie_web (id_gdo, id_promo, id_canale, id_formato, pubblicata, bozza)
       VALUES (:idGdo, :idPromo, :idCanale, :idFormato, CAST(:rovinata AS jsonb), '"x"')`,
      { replacements: { ...kit, rovinata: JSON.stringify(rovinata) } }
    );
    return rovinata;
  };
  /** Le grafiche confermate, con chi l'ha fatto. */
  const confermate = async () =>
    new Map((await GraficaWeb.findAll({ raw: true })).filter(({ confermata_il }) => confermata_il !== null).map(({ id, testo, confermata_da }) => [id, [testo, confermata_da]]));

  beforeEach(async () => {
    await svuotaTabelle(...TABELLE, 'files_runtime', 'runtime_kit', 'promo', 'aree', 'canali', 'gdo');
    vi.useFakeTimers({ now: new Date('2027-01-11T09:00:00Z'), toFake: ['Date'] });
    leggibili.clear();
    offerteDelKit.clear();
    kit = leggibile(await creaKitRuntime({ validitaDal: new Date('2027-01-04T23:00:00Z'), validitaAl: new Date('2027-01-17T23:00:00Z') }));
    finti.cliente = kit.idGdo;
    utente = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:utente, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { utente, email: `${utente}@esempio.it` } }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('bozza, pubblicazione e versioni', () => {
    it('il primo salvataggio crea la riga; sale di versione solo quella che cambia', async () => {
      expect(await apri()).toMatchObject({ versioni: { regia: 0, sito: 0 }, pubblicata: con({}), bozza: null });

      expect(await salva({ regia: 0, sito: 0 }, con({ fondo: '#aa0000' }))).toMatchObject({ versioni: { regia: 1, sito: 0 }, pubblicata: con({}), bozza: con({ fondo: '#aa0000' }) });
      expect(await rigaSito()).toBeNull();
      expect(await salva({ regia: 1, sito: 0 }, con({ fondo: '#aa0000' }, fissi('Aperti la domenica')))).toMatchObject({ versioni: { regia: 1, sito: 1 } });
      // Lo stesso contenuto non e' una modifica
      expect(await salva({ regia: 1, sito: 1 }, con({ fondo: '#aa0000' }, fissi('Aperti la domenica')))).toMatchObject({ versioni: { regia: 1, sito: 1 } });
      expect(await RegiaWeb.findOne({ raw: true })).toMatchObject({ id_promo: kit.idPromo, pubblicata: null, aggiornato_da: utente, aggiornato_il: new Date('2027-01-11T09:00:00Z') });

      const pubblicata = await pubblica({ regia: 1, sito: 1 });
      expect(pubblicata).toMatchObject({ versioni: { regia: 2, sito: 2 }, bozza: null });
      expect(pubblicata.pubblicata).toEqual(con({ fondo: '#aa0000' }, fissi('Aperti la domenica')));
    });

    it('tornare alla pubblicata toglie le modifiche di tutte e due, e nelle colonne resta NULL', async () => {
      await salva({ regia: 0, sito: 0 }, con({ forma: 'festa' }));
      await pubblica({ regia: 1, sito: 0 });
      await salva({ regia: 2, sito: 0 }, con({ forma: 'grande' }, fissi('Chiusi per ferie')));

      expect(await ripristina({ regia: 3, sito: 1 })).toMatchObject({ versioni: { regia: 4, sito: 2 }, pubblicata: con({ forma: 'festa' }), bozza: null });
      await expect(pubblica({ regia: 4, sito: 2 })).rejects.toMatchObject({ httpStatus: 400 });
      // Non il null di JSON: le altre letture chiedono IS NULL
      expect(await sequelize.query('SELECT r.bozza IS NULL AS regia, s.composizione_bozza IS NULL AS sito FROM regie_web r, sito_web_gdo s', { type: QueryTypes.SELECT }))
        .toEqual([{ regia: true, sito: true }]);
    });

    it('una bozza riportata uguale alla pubblicata non e\' piu\' una modifica', async () => {
      await salva({ regia: 0, sito: 0 }, con({ forma: 'festa' }));
      expect(await salva({ regia: 1, sito: 0 }, con({}))).toMatchObject({ versioni: { regia: 2, sito: 0 }, bozza: null });
    });

    it('una versione superata di una delle due righe e\' un conflitto, e non cambia niente', async () => {
      await salva({ regia: 0, sito: 0 }, con({ forma: 'festa' }, fissi('Aperti la domenica')));
      const prima = [await RegiaWeb.findAll({ raw: true }), await rigaSito()];

      for (const versioni of [{ regia: 0, sito: 1 }, { regia: 1, sito: 0 }, { regia: 2, sito: 1 }]) {
        await expect(salva(versioni, con({ forma: 'grande' }))).rejects.toMatchObject(CONFLITTO);
        await expect(pubblica(versioni)).rejects.toMatchObject(CONFLITTO);
        await expect(ripristina(versioni)).rejects.toMatchObject(CONFLITTO);
      }
      expect([await RegiaWeb.findAll({ raw: true }), await rigaSito()]).toEqual(prima);
    });

    it('due bozze insieme con le stesse versioni: una passa, l\'altra e\' un conflitto', async () => {
      const insieme = async (versioni: VersioniRegia, contenuti: [ContenutoRegia, ContenutoRegia]) => {
        const esiti = await Promise.allSettled(contenuti.map(contenuto => salva(versioni, contenuto)));
        const rifiutati = esiti.filter(esito => esito.status === 'rejected');
        expect(rifiutati).toHaveLength(1);
        expect(rifiutati[0].reason).toMatchObject(CONFLITTO);
        expect((await apri()).bozza).toEqual(contenuti[esiti.findIndex(({ status }) => status === 'fulfilled')]);
      };
      // La prima volta le righe non ci sono, la seconda si aggiornano; poi solo i blocchi di tutte le promozioni
      await insieme({ regia: 0, sito: 0 }, [con({ forma: 'festa' }, fissi('a')), con({ forma: 'grande' }, fissi('b'))]);
      await insieme({ regia: 1, sito: 1 }, [con({ forma: 'coppia' }), con({ forma: 'percentuale' })]);
      const { versioni } = await apri();
      await insieme(versioni, [con({}, fissi('c')), con({}, fissi('d'))]);
    });

    it('un errore a meta\' non lascia scritta una riga sola', async () => {
      await sequelize.query("ALTER TABLE regie_web ADD CONSTRAINT prova_guasto CHECK (bozza ->> 'forma' IS DISTINCT FROM 'festa')");
      try {
        await expect(salva({ regia: 0, sito: 0 }, con({ forma: 'festa' }, fissi('Aperti la domenica')))).rejects.toThrow();
      } finally {
        await sequelize.query('ALTER TABLE regie_web DROP CONSTRAINT prova_guasto');
      }
      expect([await RegiaWeb.count(), await rigaSito()]).toEqual([0, null]);
    });
  });

  describe('i blocchi di tutte le promozioni in bozza sono anche di un\'altra persona', () => {
    const DA_FINIRE = fissi('Avviso da finire');
    let altra: KitDiProva;

    /** Una persona prepara un avviso per tutte le promozioni; un'altra cambia la forma di un'altra promozione. */
    beforeEach(async () => {
      altra = leggibile(await creaKitRuntime({ stessaCombinazioneDi: kit }));
      await salva({ regia: 0, sito: 0 }, con({}, DA_FINIRE));
      const { versioni, bozza } = await apri(altra);
      expect(bozza).toEqual(con({}, DA_FINIRE));
      expect((await salva(versioni, con({ forma: 'festa' }, DA_FINIRE), altra)).versioni).toEqual({ regia: 1, sito: 1 });
    });

    it('tornare alla pubblicata per una sola promozione lascia i blocchi in bozza', async () => {
      expect(await ripristina({ regia: 1, sito: 1 }, altra, false)).toMatchObject({ versioni: { regia: 2, sito: 1 }, bozza: con({}, DA_FINIRE) });
      expect((await apri()).bozza).toEqual(con({}, DA_FINIRE));

      expect(await ripristina({ regia: 2, sito: 1 }, altra)).toMatchObject({ versioni: { regia: 2, sito: 2 }, bozza: null });
      expect((await apri()).bozza).toBeNull();
    });

    it('pubblicare una sola promozione non manda online i blocchi da finire', async () => {
      const aperta = await pubblica({ regia: 1, sito: 1 }, altra, false);
      expect(aperta).toMatchObject({ versioni: { regia: 2, sito: 1 }, pubblicata: con({ forma: 'festa' }), bozza: con({ forma: 'festa' }, DA_FINIRE) });
      expect(await rigaSito()).toMatchObject({ composizione: null, composizione_bozza: DA_FINIRE });
      expect(await regiePubblicate(kit.idGdo, [altra])).toEqual([{ ...REGIA_VUOTA, forma: 'festa' }]);

      // Di quella promozione non resta niente da pubblicare; con i blocchi di tutte si'
      await expect(pubblica({ regia: 2, sito: 1 }, altra, false)).rejects.toMatchObject({ httpStatus: 400 });
      expect(await pubblica({ regia: 2, sito: 1 }, altra)).toMatchObject({ versioni: { regia: 2, sito: 2 }, pubblicata: con({ forma: 'festa' }, DA_FINIRE), bozza: null });
    });
  });

  describe('un blocco passa da questa promozione a tutte, o viceversa', () => {
    const buono: Blocco = { id: 'b-buono', tipo: 'buono', titolo: 'Buono spesa', valore: '10 €', testo: '', condizione: '', visibilita: VISIBILE_A_TUTTI };
    const nessuno: BlocchiFissi = { formato: 2, blocchi: [] };
    const inQuesta = con({ blocchi: [buono] }, nessuno);
    const inTutte = con({}, { formato: 2, blocchi: [{ posizione: 'fine', blocco: buono }] });

    const stato = async (dove = kit) => {
      const { versioni, pubblicata, bozza } = await apri(dove);
      return { versioni, pubblicata, bozza };
    };
    const copieOnline = async (dove = kit) => {
      const { pagina } = await regia.prova(kit.idGdo, dove.idRuntime, { ...(await apri(dove)).pubblicata, giorno: '2027-01-12', idPuntoVendita: null });
      return pagina.tipo === 'volantino' ? pagina.sezioni.filter(({ id }) => id === buono.id).length : null;
    };
    const altraPromo = async (nomePromo: string, validitaAl = new Date('2027-02-14T08:00:00Z'), statoPromo = 'VALIDA') =>
      leggibile(await creaKitRuntime({ stessaCombinazioneDi: kit, nomePromo, validitaAl, statoPromo }));

    it.each([['da questa a tutte', inQuesta, inTutte], ['da tutte a questa', inTutte, inQuesta]])('%s: a meta\' non si pubblica ne\' si scarta, insieme si\'', async (_nome, prima, dopo) => {
      await salva({ regia: 0, sito: 0 }, prima);
      await pubblica((await apri()).versioni);
      await salva((await apri()).versioni, dopo);
      const spostato = await stato();
      expect(await copieOnline()).toBe(1);

      await expect(pubblica(spostato.versioni, kit, false)).rejects.toMatchObject(SPOSTATO);
      await expect(ripristina(spostato.versioni, kit, false)).rejects.toMatchObject(SPOSTATO);
      expect(await stato()).toEqual(spostato);

      expect(await ripristina(spostato.versioni)).toMatchObject({ pubblicata: prima, bozza: null });
      await salva((await apri()).versioni, dopo);
      expect(await pubblica((await apri()).versioni)).toMatchObject({ pubblicata: dopo, bozza: null });
      expect(await copieOnline()).toBe(1);
      // La regia resta modificabile: nessun contenuto ha due volte lo stesso blocco
      expect(await salva((await apri()).versioni, { ...dopo, regia: { ...dopo.regia, forma: 'festa' } })).toMatchObject({ pubblicata: dopo });
    });

    it.each([['nella regia di una promozione', inTutte, inQuesta], ['fra quelli di tutte', inQuesta, inTutte]])('spostato %s e non pubblicato, da un\'altra promozione non si tocca', async (_nome, prima, dopo) => {
      const inverno = await altraPromo('Speciale inverno');
      await salva({ regia: 0, sito: 0 }, prima);
      await pubblica((await apri()).versioni);
      await salva((await apri()).versioni, dopo);
      await salva((await apri(inverno)).versioni, con({ forma: 'grande' }, dopo.fissi), inverno);
      const iniziale = [await stato(), await stato(inverno)];

      for (const chiamata of [pubblica, ripristina]) {
        await expect(chiamata(iniziale[1].versioni, inverno)).rejects.toMatchObject({ ...SPOSTATO, message: expect.stringContaining('"Promo di prova" (Superstore, Volantino)') });
      }
      expect([await stato(), await stato(inverno)]).toEqual(iniziale);

      // La sola altra promozione si', e poi la prima con i suoi blocchi: ogni pagina ne ha al piu' uno
      await pubblica(iniziale[1].versioni, inverno, false);
      await pubblica((await apri()).versioni);
      expect([await copieOnline(), await copieOnline(inverno)]).toEqual([1, dopo === inTutte ? 1 : 0]);
      for (const dove of [kit, inverno]) {
        const { pubblicata, bozza } = await stato(dove);
        expect([pubblicata, bozza ?? pubblicata].map(problemaContenutoRegia)).toEqual([null, null]);
      }
    });

    it('chi salva da un\'altra promozione non rimette fra tutte un blocco che ora e\' di una sola', async () => {
      const inverno = await altraPromo('Speciale inverno');
      await salva({ regia: 0, sito: 0 }, inQuesta);
      const { versioni } = await apri(inverno);
      await expect(salva(versioni, inTutte, inverno)).rejects.toMatchObject({ ...SPOSTATO, message: expect.stringContaining('"Promo di prova" (Superstore, Volantino)') });
      expect((await apri(inverno)).bozza).toEqual(con({}, nessuno));
    });

    it('una promozione finita o eliminata non ferma nessuno: da li\' non si potrebbe rimediare', async () => {
      const finita = await altraPromo('Autunno', new Date('2027-01-10T08:00:00Z'));
      const eliminata = await altraPromo('Annullata', undefined, 'ELIMINATA');
      for (const dove of [finita, eliminata]) await salva((await apri(dove)).versioni, inQuesta, dove);
      expect(await RegiaWeb.count()).toBe(2);

      expect(await salva((await apri()).versioni, inTutte)).toMatchObject({ bozza: inTutte });
      expect(await pubblica((await apri()).versioni)).toMatchObject({ pubblicata: inTutte, bozza: null });
    });
  });

  describe('la riga condivisa con impostazioni e stile', () => {
    it('i blocchi di tutte le promozioni non toccano il resto della riga, e chi salvava lo stile da prima se ne accorge', async () => {
      await sito.salvaStile(kit.idGdo, { versione: 0, stile: STILE }, utente);
      await salva({ regia: 0, sito: 1 }, con({}, fissi('Aperti la domenica')));
      await expect(sito.salvaStile(kit.idGdo, { versione: 1, stile: { ...STILE, marchio: '#1e293b' } }, utente)).rejects.toMatchObject(CONFLITTO);

      await pubblica({ regia: 0, sito: 2 });
      expect(await rigaSito()).toMatchObject({ versione: 3, stile: STILE, composizione: fissi('Aperti la domenica'), composizione_bozza: null });
      expect(await RegiaWeb.count()).toBe(0);
    });

    it('stile e blocchi salvati insieme: uno dei due e\' un conflitto, mai una modifica persa', async () => {
      for (const versione of [0, 1]) {
        const marchio = versione === 0 ? '#004d40' : '#1e293b';
        const testo = `Avviso ${versione}`;
        const [stile, blocchi] = await Promise.allSettled([
          sito.salvaStile(kit.idGdo, { versione, stile: { ...STILE, marchio } }, utente),
          salva({ regia: 0, sito: versione }, con({}, fissi(testo))),
        ]);
        expect([stile.status, blocchi.status].sort()).toEqual(['fulfilled', 'rejected']);
        const riga = await rigaSito();
        expect(riga?.versione).toBe(versione + 1);
        if (stile.status === 'fulfilled') expect(riga?.stile).toMatchObject({ marchio });
        else expect(riga?.composizione_bozza).toEqual(fissi(testo));
      }
    });

    it('una composizione del formato vecchio si legge come blocchi, e resta com\'e\' finche\' nessuno la cambia', async () => {
      const vecchia = [
        { id: 'a', tipo: 'testo', titolo: 'Avviso', testo: 'Aperti la domenica', dal: null, al: null, insegne: [], aree: [] },
        { id: 'r', tipo: 'reparti', titolo: '', dal: null, al: null, insegne: [], aree: [] },
      ];
      await sequelize.query('INSERT INTO sito_web_gdo (id_gdo, composizione) VALUES (:idGdo, CAST(:vecchia AS jsonb))', { replacements: { idGdo: kit.idGdo, vecchia: JSON.stringify(vecchia) } });

      const { pubblicata, bozza } = await apri();
      expect(bozza).toBeNull();
      expect(pubblicata.fissi.blocchi.map(({ posizione, blocco }) => [posizione, blocco.tipo])).toEqual([['inizio', 'testo'], ['fine', 'sfogliabile']]);
      await salva({ regia: 0, sito: 1 }, con({ forma: 'festa' }, pubblicata.fissi));
      await pubblica({ regia: 1, sito: 1 });
      expect((await rigaSito())?.composizione).toEqual(vecchia);
    });
  });

  describe('per quali volantini vale', () => {
    it('una regia per tutte le aree, con le sue eccezioni; la bozza di un\'area e\' quella dell\'altra', async () => {
      const inUmbria = await altroKit('idArea');
      const bozza = con({ fondo: '#aa0000', aree: { [inUmbria.idArea]: { titolo: null, fondo: '#003366', forma: null } } });
      await salva({ regia: 0, sito: 0 }, bozza);

      expect(await apri(inUmbria)).toMatchObject({ idKit: inUmbria.idRuntime, versioni: { regia: 1, sito: 0 }, bozza });
      await expect(salva({ regia: 0, sito: 0 }, con({}), inUmbria)).rejects.toMatchObject(CONFLITTO);
      await pubblica({ regia: 1, sito: 0 }, inUmbria);
      expect(await apri()).toMatchObject({ versioni: { regia: 2, sito: 0 }, pubblicata: bozza, bozza: null });
      expect(await RegiaWeb.count()).toBe(1);
    });

    it('stessa promozione, insegna e area ma un altro formato: un\'altra regia', async () => {
      const tascabile = await altroKit('idFormato');
      expect([tascabile.idPromo, tascabile.idCanale, tascabile.idArea]).toEqual([kit.idPromo, kit.idCanale, kit.idArea]);
      await salva({ regia: 0, sito: 0 }, con({ forma: 'festa' }));

      expect(await apri(tascabile)).toMatchObject({ versioni: { regia: 0, sito: 0 }, bozza: null });
      await salva({ regia: 0, sito: 0 }, con({ forma: 'grande' }), tascabile);
      await pubblica({ regia: 1, sito: 0 }, tascabile);
      expect(await apri()).toMatchObject({ versioni: { regia: 1, sito: 0 }, pubblicata: con({}), bozza: con({ forma: 'festa' }) });
      // Al sito arrivano nell'ordine chiesto, e chi non ha mai pubblicato non ha una regia
      expect(await regiePubblicate(kit.idGdo, [kit, tascabile, { ...kit, idPromo: randomUUID() }])).toEqual([REGIA_VUOTA, { ...REGIA_VUOTA, forma: 'grande' }, REGIA_VUOTA]);
      expect(await regiePubblicate(randomUUID(), [tascabile])).toEqual([REGIA_VUOTA]);
      expect(await regiePubblicate(kit.idGdo, [])).toEqual([]);
    });

    it('la scelta su un capitolo che non c\'e\' piu\' resta salvata: potrebbe nascondere qualcosa', async () => {
      const orfana = con({ capitoli: { 'r-cantina-1': { ...CAPITOLO_SENZA_SCELTE, nascosto: true, offerte: [VINO] } } });
      await salva({ regia: 0, sito: 0 }, orfana);
      const { capitoli, pubblicata } = await pubblica({ regia: 1, sito: 0 });

      expect(capitoli.map(({ id }) => id)).toEqual(['r-ortofrutta-1']);
      expect(pubblicata).toEqual(orfana);
    });

    it('di un capitolo scelto che qui manca si dice in quali altre aree c\'e\' ancora, e dove non si sa', async () => {
      const umbria = await conPdf(await altroKit('idArea'));
      const toscana = await conPdf(await altroKit('idArea'), 'altro-pdf');
      await conPdf(kit);
      // Stessa promozione ma un altro formato: un'altra regia, non conta
      const tascabile = await conPdf(await altroKit('idFormato'));
      const dispensa = await creaGrafica('testata', 'Dispensa');
      for (const dove of [kit, tascabile]) await creaVeste(dove, lettura(dispensa));
      await creaVeste(umbria, lettura());

      const nascosta = con({ capitoli: { [`g-${dispensa}`]: { ...CAPITOLO_SENZA_SCELTE, nascosto: true } } });
      expect((await salva((await apri()).versioni, nascosta)).altrove).toEqual([]);
      // Il volantino della Toscana non e' ancora stato letto
      const atteso = [{ idCapitolo: `g-${dispensa}`, presente: [kit.idArea], incerto: [toscana.idArea] }];
      expect((await apri(umbria)).altrove).toEqual(atteso);
      expect((await pubblica((await apri()).versioni, umbria)).altrove).toEqual(atteso);

      // Un capitolo di reparto si riconosce dalle offerte, anche senza lettura
      offerteDelKit.set(toscana.idRuntime, [offerta(MELE, 2), offerta(VINO, 3, 'Bevande')]);
      const bevande = con({ capitoli: { 'r-bevande-1': { ...CAPITOLO_SENZA_SCELTE, nascosto: true, offerte: [VINO] } } });
      expect((await salva((await apri(umbria)).versioni, bevande, umbria)).altrove).toEqual([{ idCapitolo: 'r-bevande-1', presente: [toscana.idArea], incerto: [] }]);
    });

    it('nascosto un capitolo che la lettura ha appena sostituito: un conflitto, e niente di scritto', async () => {
      const nascosto = con({ capitoli: { 'r-ortofrutta-1': { ...CAPITOLO_SENZA_SCELTE, nascosto: true } } }, fissi('Aperti la domenica'));
      const { versioni, capitoli } = await apri();
      expect(capitoli.map(({ id }) => id)).toEqual(['r-ortofrutta-1']);
      const testata = await creaGrafica('testata', 'Il nostro orto');
      await creaVeste(kit, lettura(testata));

      await expect(salva(versioni, nascosto)).rejects.toMatchObject({ httpStatus: 409, code: 'SITO_WEB_CAPITOLO_SUPERATO' });
      expect([await RegiaWeb.count(), await rigaSito()]).toEqual([0, null]);

      // Riaperta, si nasconde il capitolo di adesso
      const [{ id }] = (await apri()).capitoli;
      expect(id).toBe(`g-${testata}`);
      const { bozza } = await salva(versioni, con({ capitoli: { [id]: { ...CAPITOLO_SENZA_SCELTE, nascosto: true } } }));
      expect(bozza?.regia.capitoli[id].offerte).toEqual([MELE]);
    });

    it('un capitolo nascosto ricorda le sue offerte: salvando da un\'altra area restano, e si uniscono a quelle di li\'', async () => {
      const inUmbria = await altroKit('idArea');
      offerteDelKit.set(kit.idRuntime, [offerta(MELE, 2), offerta(VINO, 3, 'Bevande')]);
      offerteDelKit.set(inUmbria.idRuntime, [offerta(PERE, 2)]);
      const nascosta = (offerte: string[], altro: Partial<Regia> = {}) => con({ ...altro, capitoli: { 'r-bevande-1': { ...CAPITOLO_SENZA_SCELTE, nascosto: true, offerte } } });

      expect((await salva({ regia: 0, sito: 0 }, nascosta([]))).bozza).toEqual(nascosta([VINO]));
      // In Umbria quel capitolo non c'e'
      const { capitoli, bozza } = await apri(inUmbria);
      expect(capitoli.map(({ id }) => id)).toEqual(['r-ortofrutta-1']);
      expect(bozza).toEqual(nascosta([VINO]));
      expect((await salva({ regia: 1, sito: 0 }, nascosta([VINO], { forma: 'festa' }), inUmbria)).bozza).toEqual(nascosta([VINO], { forma: 'festa' }));

      offerteDelKit.set(inUmbria.idRuntime, [offerta(PERE, 2), offerta(BIRRA, 3, 'Bevande')]);
      expect((await salva({ regia: 2, sito: 0 }, nascosta([VINO]), inUmbria)).bozza).toEqual(nascosta([BIRRA, VINO]));
      await pubblica({ regia: 3, sito: 0 });
      // Le offerte di qui sono gia' ricordate: risalvare la stessa regia non e' una modifica, da nessuna area
      expect(await salva({ regia: 4, sito: 0 }, nascosta([BIRRA, VINO]))).toMatchObject({ versioni: { regia: 4, sito: 0 }, bozza: null });
      expect(await salva({ regia: 4, sito: 0 }, nascosta([BIRRA, VINO]), inUmbria)).toMatchObject({ versioni: { regia: 4, sito: 0 }, bozza: null });
    });

    it('una regia pubblicata rovinata: dal sito non esce nessuna offerta, perche\' non si sa quali nascondeva', async () => {
      const offerteSulSito = async () => {
        const pagina = await paginaDelKit(kit.idGdo, await edizioni.leggiKit(kit.idRuntime, kit.idGdo));
        return pagina.tipo === 'volantino' ? pagina.offerte.map(({ id }) => id) : null;
      };
      expect(await offerteSulSito()).toEqual([MELE]);

      const rovinata = await creaRovinata();
      expect(await regiePubblicate(kit.idGdo, [kit])).toEqual([rovinata]);
      expect(await offerteSulSito()).toEqual([]);
    });

    it('la prova mostra scelte mai salvate, in un giorno qualsiasi, e non scrive niente', async () => {
      const orfano = `g-${randomUUID()}`;
      const { pagina, voci, orfani } = await regia.prova(kit.idGdo, kit.idRuntime, {
        ...con({ capitoli: { [orfano]: { ...CAPITOLO_SENZA_SCELTE, nascosto: true, offerte: [MELE] } } }, fissi('Aperti la domenica')), giorno: '2027-01-15', idPuntoVendita: null,
      });

      expect(pagina).toMatchObject({ tipo: 'volantino' });
      expect(orfani).toMatchObject([{ idCapitolo: orfano, blocca: true }]);
      // Ha le offerte del capitolo nascosto: finche' non si decide non si vede
      expect(voci).toMatchObject([{ id: 'b-avviso', tipo: 'blocco-fisso', nonSiVede: null }, { id: 'r-ortofrutta-1', tipo: 'capitolo', nonSiVede: 'da-decidere' }]);
      expect([await RegiaWeb.count(), await rigaSito()]).toEqual([0, null]);
    });
  });

  describe('la conferma delle grafiche', () => {
    it('pubblicando si confermano titolo e testata, e il volantino con lo stesso titolo diventa certo', async () => {
      const inUmbria = await altroKit('idArea');
      const [titolo, ignorato, testata] = [await creaGrafica('titolo', 'Sapori di casa'), await creaGrafica('titolo', 'Altro'), await creaGrafica('testata', null)];
      await creaVeste(kit, lettura(testata));
      await creaVeste(inUmbria, lettura());
      const bozza = con({ titolo: { tipo: 'grafica', grafica: titolo }, capitoli: { [`g-${testata}`]: { ...CAPITOLO_SENZA_SCELTE, nome: 'Il nostro orto' } } });
      expect((await salva({ regia: 0, sito: 0 }, bozza)).capitoli).toMatchObject([{ nome: 'In primo piano', nomeDaConfermare: true }]);
      expect((await confermate()).size).toBe(0);

      const aperta = await pubblica({ regia: 1, sito: 0 });

      expect(await confermate()).toEqual(new Map([[titolo, ['Sapori di casa', utente]], [testata, ['Il nostro orto', utente]]]));
      expect((await GraficaWeb.findByPk(ignorato, { raw: true }))?.confermata_il).toBeNull();
      expect(aperta.capitoli).toMatchObject([{ nome: 'Il nostro orto', nomeDaConfermare: false }]);
      expect(aperta.veste).toMatchObject({ stato: 'certa', grafica: { id: titolo, confermata: true } });
      expect((await apri(inUmbria)).veste.stato).toBe('certa');
    });

    it('il testo di una testata scritto in bozza si vede solo nella prova: online, anche nelle altre promozioni, solo dopo la pubblicazione', async () => {
      const altra = leggibile(await creaKitRuntime({ stessaCombinazioneDi: kit }));
      const testata = await creaGrafica('testata', null);
      await creaVeste(kit, lettura(testata));
      await creaVeste(altra, lettura(testata));
      const capitoloSulSito = async (dove: KitDiProva) => {
        const pagina = await paginaDelKit(kit.idGdo, await edizioni.leggiKit(dove.idRuntime, kit.idGdo));
        return pagina.tipo === 'volantino' ? pagina.sezioni.find(({ id }) => id === `g-${testata}`) : null;
      };
      const conNome = (altro: Partial<Regia['capitoli'][string]> = {}) => con({ capitoli: { [`g-${testata}`]: { ...CAPITOLO_SENZA_SCELTE, nome: 'Il nostro orto', ...altro } } });
      const inProva = async (contenuto: ContenutoRegia) => {
        const { pagina } = await regia.prova(kit.idGdo, kit.idRuntime, { ...contenuto, giorno: '2027-01-11', idPuntoVendita: null });
        return pagina.tipo === 'volantino' ? pagina.sezioni.find(({ id }) => id === `g-${testata}`) : null;
      };
      const disegnata = { titolo: 'Il nostro orto', testata: { larghezza: IMMAGINE.larghezza, altezza: IMMAGINE.altezza } };

      expect(await inProva(con({}))).toMatchObject({ titolo: 'In primo piano', testata: null });
      expect(await inProva(conNome())).toMatchObject(disegnata);
      expect(await inProva(conNome({ senzaTestata: true }))).toMatchObject({ titolo: 'Il nostro orto', testata: null });

      await salva({ regia: 0, sito: 0 }, conNome());
      expect((await confermate()).size).toBe(0);
      for (const dove of [kit, altra]) expect(await capitoloSulSito(dove)).toMatchObject({ titolo: 'In primo piano', testata: null });

      await pubblica({ regia: 1, sito: 0 });
      for (const dove of [kit, altra]) expect(await capitoloSulSito(dove)).toMatchObject(disegnata);
    });

    it('se la conferma non riesce la regia resta in bozza, e nessun titolo e\' confermato', async () => {
      // Un titolo senza testo non si puo' confermare: lo dice un vincolo della tabella
      const [buono, muto] = [await creaGrafica('titolo', 'Sapori di casa'), await creaGrafica('titolo', null)];
      const bozza = con({ titolo: { tipo: 'grafica', grafica: buono }, aree: { [kit.idArea]: { titolo: { tipo: 'grafica', grafica: muto }, fondo: null, forma: null } } });
      await salva({ regia: 0, sito: 0 }, bozza);

      await expect(pubblica({ regia: 1, sito: 0 })).rejects.toThrow();
      expect((await confermate()).size).toBe(0);
      expect(await apri()).toMatchObject({ versioni: { regia: 1, sito: 0 }, pubblicata: con({}), bozza });
    });

    it('il titolo di un\'altra GDO non si puo\' scegliere', async () => {
      const altra = await creaKitRuntime();
      const altrui = await creaGrafica('titolo', 'Sapori di casa', altra.idGdo);
      await expect(salva({ regia: 0, sito: 0 }, con({ titolo: { tipo: 'grafica', grafica: altrui } }))).rejects.toMatchObject({ httpStatus: 404 });
      expect(await RegiaWeb.count()).toBe(0);
    });
  });

  describe('la linea del tempo', () => {
    const creaEdizione = async ({ idRuntime, idGdo, idPromo, idCanale, idArea }: KitDiProva) => EdizioneWeb.create({
      id_runtime_kit: idRuntime, versione: 1, id_gdo: idGdo, id_promo: idPromo, id_canale: idCanale, id_area: idArea, origine: 'pubblicazione',
      impronta: (await vive.edizioniDeiKit([idRuntime])).get(idRuntime)?.impronta ?? '',
      contenuto: { formato: 1, insegna: 'Superstore', area: 'Toscana', improntaPdf: improntaDelPdf(PDF), proporzioni: [0.7], offerte: [offerta(MELE, 1)] },
      privato: { idPdf: PDF, chiavi: { [MELE]: ['c-mele'] }, semaforo: { colore: 'verde' } },
    });
    const finita = (al: string) => ({ validitaDal: new Date('2026-10-01T08:00:00Z'), validitaAl: new Date(al) });

    beforeEach(() => SitoWebGdo.create({ id_gdo: kit.idGdo, data_avvio: '2027-01-01', versione: 0 }));

    it('a sito spento gli ultimi volantini, anche finiti da mesi e mai stati sul sito', async () => {
      await SitoWebGdo.destroy({ where: { id_gdo: kit.idGdo } });
      await sequelize.query('UPDATE runtime_kit SET stato = \'DISATTIVO\'');
      const base = { stessaCombinazioneDi: kit };
      const ultimo = leggibile(await conPdf(await creaKitRuntime({ ...base, nomePromo: 'Estate', validitaDal: new Date('2026-08-20T08:00:00Z'), validitaAl: new Date('2026-09-02T08:00:00Z') })));
      const prima = await conPdf(await creaKitRuntime({ ...base, nomePromo: 'Ferragosto', validitaDal: new Date('2026-08-01T08:00:00Z'), validitaAl: new Date('2026-08-14T08:00:00Z') }));
      await conPdf(await creaKitRuntime({ ...base, nomePromo: 'Troppo vecchia', validitaDal: new Date('2026-06-01T08:00:00Z'), validitaAl: new Date('2026-06-14T08:00:00Z') }));
      // Senza PDF, eliminato o di un'altra GDO non conta come ultimo
      await creaKitRuntime({ ...base, ...finita('2026-12-20T08:00:00Z') });
      await conPdf(await creaKitRuntime({ ...base, ...finita('2026-12-21T08:00:00Z'), statoLavorazione: 'ELIMINATO' }));
      await conPdf(await creaKitRuntime(finita('2026-12-22T08:00:00Z')));

      expect((await regia.elenco(kit.idGdo)).map(({ idKit, promo, al }) => [idKit, promo, al])).toEqual([
        [prima.idRuntime, 'Ferragosto', '2026-08-14'], [ultimo.idRuntime, 'Estate', '2026-09-02'],
      ]);

      // Aprirlo lo mette fra quelli da leggere; bozza e pubblicazione si salvano, e nessuna edizione nasce
      await apri(ultimo);
      expect((await VesteWeb.findAll({ raw: true })).map(({ id_runtime_kit, stato }) => [id_runtime_kit, stato])).toEqual([[ultimo.idRuntime, 'da-leggere']]);
      await salva({ regia: 0, sito: 0 }, con({ fondo: '#003366' }), ultimo);
      expect(await pubblica({ regia: 1, sito: 0 }, ultimo)).toMatchObject({ pubblicata: con({ fondo: '#003366' }), bozza: null });
      expect(await EdizioneWeb.count()).toBe(0);
    });

    it('le promozioni non finite, anche mai pubblicate, e quelle finite da poco che sono state sul sito', async () => {
      const base = { stessaCombinazioneDi: kit };
      await conPdf(kit);
      await creaEdizione(kit);
      // La seconda area prevede il volantino, ma il PDF non c'e' ancora
      const inUmbria = await altroKit('idArea');
      const tipoVolantino = await creaTipoExport('VOL', 'Volantino');
      await sequelize.query('UPDATE runtime_kit SET stato_lavorazione = \'IN_LAVORAZIONE\', tipi_di_export_in_kit = CAST(:tipi AS jsonb) WHERE id = :id', {
        replacements: { id: inUmbria.idRuntime, tipi: JSON.stringify([{ tipo_di_export_guid_id: tipoVolantino }]) },
      });
      const futura = await conPdf(await creaKitRuntime({ ...base, nomePromo: 'Speciale inverno', validitaDal: new Date('2027-02-01T08:00:00Z'), validitaAl: new Date('2027-02-14T08:00:00Z') }));
      const daPoco = await conPdf(await creaKitRuntime({ ...base, nomePromo: 'Autunno', ...finita('2026-12-20T08:00:00Z') }));
      await creaEdizione(daPoco);
      await VolantinoWeb.create({ id_runtime_kit: daPoco.idRuntime, ritirato_il: new Date('2026-12-10T08:00:00Z') });
      // Fuori: finita da poco ma mai sul sito, finita da tanto, eliminati, non volantini, di un'altra GDO
      await conPdf(await creaKitRuntime({ ...base, ...finita('2026-12-21T08:00:00Z') }));
      await creaEdizione(await conPdf(await creaKitRuntime({ ...base, ...finita('2026-11-01T08:00:00Z') })));
      await conPdf(await creaKitRuntime({ ...base, promo: kit, statoLavorazione: 'ELIMINATO' }));
      await conPdf(await creaKitRuntime({ ...base, statoPromo: 'ELIMINATA' }));
      await creaKitRuntime({ ...base, promo: kit });
      await conPdf(await creaKitRuntime());

      await salva({ regia: 0, sito: 0 }, con({ fondo: '#003366' }));
      await pubblica({ regia: 1, sito: 0 });
      await salva({ regia: 2, sito: 0 }, con({ fondo: '#aa0000' }));
      const elenco = await regia.elenco(kit.idGdo);

      expect(elenco.map(({ idKit, promo, formato, tinta, modificata, dal, al }) => ({ idKit, promo, formato, tinta, modificata, dal, al }))).toEqual([
        { idKit: daPoco.idRuntime, promo: 'Autunno', formato: null, tinta: null, modificata: false, dal: '2026-10-01', al: '2026-12-20' },
        { idKit: kit.idRuntime, promo: 'Promo di prova', formato: null, tinta: '#003366', modificata: true, dal: '2027-01-05', al: '2027-01-18' },
        { idKit: futura.idRuntime, promo: 'Speciale inverno', formato: null, tinta: null, modificata: false, dal: '2027-02-01', al: '2027-02-14' },
      ]);
      expect(elenco.map(({ aree }) => aree.map(({ idKit, sito: stato }) => [idKit, stato]).sort())).toEqual([
        [[daPoco.idRuntime, 'ritirato']],
        [[kit.idRuntime, 'online'], [inUmbria.idRuntime, 'non-sul-sito']].sort(),
        [[futura.idRuntime, 'non-sul-sito']],
      ]);
    });

    it('una regia rovinata non toglie la linea del tempo ne\' si apre come errore; salvandone un\'altra si ripara', async () => {
      await conPdf(kit);
      const tascabile = await conPdf(await altroKit('idFormato'));
      await salva({ regia: 0, sito: 0 }, con({ fondo: '#003366' }), tascabile);
      await pubblica({ regia: 1, sito: 0 }, tascabile);
      await creaRovinata();

      expect(new Map((await regia.elenco(kit.idGdo)).map(({ idKit, tinta }) => [idKit, tinta]))).toEqual(new Map([[kit.idRuntime, null], [tascabile.idRuntime, '#003366']]));
      expect(await apri()).toMatchObject({ versioni: { regia: 1, sito: 0 }, pubblicata: con({}), bozza: null });

      await salva({ regia: 1, sito: 0 }, con({ forma: 'festa' }));
      await pubblica({ regia: 2, sito: 0 });
      expect(await regiePubblicate(kit.idGdo, [kit])).toEqual([{ ...REGIA_VUOTA, forma: 'festa' }]);
    });

    it('due formati della stessa insegna sono due voci, con il loro nome', async () => {
      await conPdf(kit);
      const tascabile = await conPdf(await altroKit('idFormato'));
      expect(new Map((await regia.elenco(kit.idGdo)).map(({ idKit, formato }) => [idKit, formato]))).toEqual(new Map([[kit.idRuntime, 'Volantino'], [tascabile.idRuntime, 'Tascabile']]));
    });

    it('con piu\' volantini le letture del database restano le stesse', async () => {
      await conPdf(kit);
      await creaVeste(kit, lettura());
      const letture = async () => {
        const spia = vi.spyOn(sequelize, 'query');
        const voci = (await regia.elenco(kit.idGdo)).length;
        const quante = spia.mock.calls.length;
        spia.mockRestore();
        return [voci, quante];
      };
      const [voci, prima] = await letture();
      for (let numero = 0; numero < 4; numero += 1) {
        const altro = await conPdf(await creaKitRuntime({ stessaCombinazioneDi: kit, validitaAl: new Date('2027-01-17T23:00:00Z') }));
        await creaVeste(altro, lettura());
      }
      expect([voci, ...await letture()]).toEqual([1, 5, prima]);
    });
  });
});
