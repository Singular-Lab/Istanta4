import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from '../../../../lib/enums';
import { NotFoundError } from '../../../../lib/errors';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaReferenza, creaTipoExport, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { PuntoVenditaService } from '../../services/PuntoVenditaService';
import { StoriaPuntoVenditaService } from '../../services/StoriaPuntoVenditaService';
import { CHIAVE_PRESENZE_VOLANTINI, CHIAVE_RETTIFICHE_VOLANTINI } from '../../utils/metadatiPuntoVendita';
import { chiaveIndirizzo, chiaveTelefono } from '../../utils/puntoVenditaNormalization';
import { AnalisiPuntiVenditaRepository } from '../AnalisiPuntiVenditaRepository';
import { ConsultazionePuntiVenditaRepository } from '../ConsultazionePuntiVenditaRepository';
import { PosizioniRigheRepository } from '../PosizioniRigheRepository';
import { PuntoVenditaRepository } from '../PuntoVenditaRepository';
import { type NuovaRigaVolantino, PuntiVenditaVolantinoRepository } from '../PuntiVenditaVolantinoRepository';

// Le letture e scritture della storia dei punti vendita su PostgreSQL: righe dei volantini per kit,
// riabbinamento, chiavi esterne, kit e promo eliminati fuori dalla storia, PDF e referenze dei volantini.
describeConDatabase('PuntiVenditaVolantinoRepository', () => {
  usaDatabase();
  const repository = new PuntiVenditaVolantinoRepository();

  beforeEach(async () => {
    await svuotaTabelle('abbinamenti_manuali_pv_volantino', 'posizioni_righe_volantino', 'punti_vendita_volantino', 'gdo', 'promo', 'formati', 'tipi_export');
  });

  /** La combinazione canale/area del kit: da li' viene la GDO della lista. */
  async function creaCombinazione(kit: KitDiProva): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (:id, :idGdo, :idCanale, :idArea, 'ATTIVO', NOW(), NOW())`,
      { replacements: { id, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea } }
    );
    return id;
  }

  async function creaPuntoVendita(kit: KitDiProva, idCombinazione: string, dati: { citta: string; indirizzo: string; telefono?: string }): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO punti_vendita (id_puntivendita, nome_puntivendita, citta_puntivendita, cap_puntivendita, indirizzo_puntivendita,
         id_combinazione_canale_area_puntivendita, id_gdo_puntivendita, telefono_puntivendita, createdat, updatedat)
       VALUES (:id, :nome, :citta, '16100', :indirizzo, :idCombinazione, :idGdo, :telefono, NOW(), NOW())`,
      { replacements: { id, nome: `PV ${dati.citta}`, ...dati, telefono: dati.telefono ?? null, idCombinazione, idGdo: kit.idGdo } }
    );
    return id;
  }

  const riga = (kit: KitDiProva, posizione: number, dati: { localita: string; indirizzo: string; telefono?: string }): NuovaRigaVolantino => ({
    id_gdo: kit.idGdo,
    id_kit_runtime: kit.idRuntime,
    id_promo: kit.idPromo,
    id_canale: kit.idCanale,
    id_area: kit.idArea,
    nome_file: 'VOL.pdf',
    posizione,
    riga: `${dati.localita} - ${dati.indirizzo}`,
    regione: 'LIGURIA',
    provincia: 'GENOVA',
    gruppo: null,
    localita: dati.localita,
    indirizzo: dati.indirizzo,
    telefono: dati.telefono ?? null,
    chiave_indirizzo: chiaveIndirizzo(dati.indirizzo),
    chiave_telefono: chiaveTelefono(dati.telefono),
  });

  const giorno = (data: string) => new Date(`${data}T00:00:00Z`);

  it('conserva una rettifica per negozio dopo la risincronizzazione e una modifica anagrafica', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Promo di prova' });
    const idCombinazione = await creaCombinazione(kit);
    const primo = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12' });
    const secondo = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Sestri 5' });
    const altro = await creaKitRuntime();
    const anagrafica = new PuntoVenditaRepository();
    const servizio = new StoriaPuntoVenditaService(repository);
    const consultazione = new ConsultazionePuntiVenditaRepository();
    const analisi = new AnalisiPuntiVenditaRepository();

    const sincronizza = async () => {
      await repository.sostituisciRigheKit(kit.idRuntime, [
        riga(kit, 1, { localita: 'GENOVA', indirizzo: 'Via Murtola 12' }),
        riga(kit, 2, { localita: 'GENOVA', indirizzo: 'Via Sestri 5' }),
      ]);
      await servizio.riabbina(kit.idGdo, { soloKit: [kit.idRuntime] });
    };
    await sincronizza();
    expect(await repository.apparizioni(primo)).toHaveLength(1);
    expect(await repository.apparizioni(secondo)).toHaveLength(1);

    await expect(servizio.rettificaVolantino(primo, altro.idGdo, kit.idRuntime, 'assente')).rejects.toThrow(NotFoundError);
    await expect(servizio.rettificaVolantino(primo, null, altro.idRuntime, 'assente')).rejects.toThrow(NotFoundError);
    const richieste = await Promise.all([
      servizio.rettificaVolantino(primo, kit.idGdo, kit.idRuntime, 'assente'),
      servizio.rettificaVolantino(primo, kit.idGdo, kit.idRuntime.toUpperCase(), 'assente'),
    ]);
    expect(richieste.map(esito => esito.modificata).sort()).toEqual([false, true]);
    await sincronizza();

    // Anche un salvataggio dei meta con valori inviati dal chiamante non può creare o sostituire rettifiche.
    await anagrafica.update(primo, { meta_puntivendita: { anacan: 'codice-importato', [CHIAVE_RETTIFICHE_VOLANTINI]: {} } });
    await anagrafica.update(secondo, { meta_puntivendita: { [CHIAVE_RETTIFICHE_VOLANTINI]: { [kit.idRuntime]: true } } });
    expect((await consultazione.trovaDellaGdo(kit.idGdo, primo))?.meta).toEqual({ anacan: 'codice-importato' });
    expect(await servizio.getRettificheVolantini(primo, kit.idGdo)).toEqual([
      expect.objectContaining({ idKit: kit.idRuntime, nomePromo: 'Promo di prova', tipo: 'assente' }),
    ]);
    expect(await servizio.getRettificheVolantini(secondo, kit.idGdo)).toEqual([]);
    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 2, abbinate: 2 });
    expect(await repository.apparizioni(primo)).toEqual([]);
    expect(await repository.kitDelPuntoVendita(primo)).toEqual([]);
    expect((await servizio.getVolantini(primo, kit.idGdo)).totale).toBe(0);
    expect((await consultazione.storiaInElenco(kit.idGdo)).map(r => r.id_punto_vendita)).toEqual([secondo]);
    expect((await repository.apparizioni(secondo)).map(r => r.idKit)).toEqual([kit.idRuntime]);
    expect((await analisi.listaDelVolantino(kit.idRuntime)).map(r => r.idPuntoVendita)).toEqual([null, secondo]);
    expect(await repository.volantiniSenzaPuntoVendita({
      idPuntoVendita: primo, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea, soloRettificate: true,
    })).toEqual([expect.objectContaining({ idKit: kit.idRuntime, rettificata: true })]);

    expect((await servizio.rettificaVolantino(primo, kit.idGdo, kit.idRuntime, null)).modificata).toBe(true);
    expect((await servizio.rettificaVolantino(primo, kit.idGdo, kit.idRuntime, null)).modificata).toBe(false);
    expect(await servizio.getRettificheVolantini(primo, kit.idGdo)).toEqual([]);
    expect(await repository.apparizioni(primo)).toHaveLength(1);
    expect((await anagrafica.findById(primo))?.meta_puntivendita).toEqual({ anacan: 'codice-importato' });
  });

  it('rettifica un volantino attivo dedotto dalla combinazione, anche senza una lista stampata acquisita', async () => {
    const kit = await creaKitRuntime({ statoPromo: STATO_PROMO.VALIDA, statoLavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO });
    const idCombinazione = await creaCombinazione(kit);
    const primo = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12' });
    const secondo = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Sestri 5' });
    const tipoExport = await creaTipoExport('VOL');
    await creaFile({ nome: 'VOL.pdf', idRuntime: kit.idRuntime, tipoExport, idOlimpoCloud: 'materiale-di-prova', mime: 'application/pdf' });
    const storia = new StoriaPuntoVenditaService(repository);
    const puntiVendita = new PuntoVenditaService(new PuntoVenditaRepository());

    expect((await puntiVendita.getVolantiniAttivi(primo)).map(v => v.id_kit)).toEqual([kit.idRuntime]);
    expect((await storia.rettificaVolantino(primo, kit.idGdo, kit.idRuntime, 'assente')).modificata).toBe(true);
    expect(await puntiVendita.getVolantiniAttivi(primo)).toEqual([]);
    expect((await puntiVendita.getVolantiniAttivi(secondo)).map(v => v.id_kit)).toEqual([kit.idRuntime]);
    expect(await repository.volantiniSenzaPuntoVendita({
      idPuntoVendita: primo, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea,
    })).toEqual([expect.objectContaining({ idKit: kit.idRuntime, rettificata: true })]);
  });

  it('segna presente un negozio assente dalla lista, solo per quella coppia, anche dopo la risincronizzazione', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Promo senza il negozio' });
    const idCombinazione = await creaCombinazione(kit);
    const stampato = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12' });
    const mancante = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Sestri 5' });
    const altroMancante = await creaPuntoVendita(kit, idCombinazione, { citta: 'Genova', indirizzo: 'Via Pra 7' });
    const senzaLista = await creaKitRuntime({ stessaCombinazioneDi: kit });
    const altraCombinazione = await creaKitRuntime({ idGdo: kit.idGdo });
    const altraGdo = await creaKitRuntime();
    const anagrafica = new PuntoVenditaRepository();
    const servizio = new StoriaPuntoVenditaService(repository);
    const consultazione = new ConsultazionePuntiVenditaRepository();
    const analisi = new AnalisiPuntiVenditaRepository();
    const assenze = (idPuntoVendita: string) => repository.volantiniSenzaPuntoVendita({
      idPuntoVendita, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea,
    });

    const sincronizza = async () => {
      await repository.sostituisciRigheKit(kit.idRuntime, [riga(kit, 1, { localita: 'GENOVA', indirizzo: 'Via Murtola 12' })]);
      await repository.sostituisciRigheKit(altraCombinazione.idRuntime, [riga(altraCombinazione, 1, { localita: 'SAVONA', indirizzo: 'Via Paleocapa 1' })]);
      await servizio.riabbina(kit.idGdo, { soloKit: [kit.idRuntime] });
    };
    await sincronizza();
    expect(await repository.apparizioni(mancante)).toEqual([]);
    expect(await assenze(mancante)).toEqual([expect.objectContaining({ idKit: kit.idRuntime })]);

    // Solo un volantino della sua combinazione, della sua GDO, con la lista registrata
    await expect(servizio.rettificaVolantino(mancante, kit.idGdo, altraGdo.idRuntime, 'presente')).rejects.toThrow(NotFoundError);
    await expect(servizio.rettificaVolantino(mancante, kit.idGdo, altraCombinazione.idRuntime, 'presente')).rejects.toThrow(NotFoundError);
    await expect(servizio.rettificaVolantino(mancante, kit.idGdo, senzaLista.idRuntime, 'presente')).rejects.toThrow(NotFoundError);
    expect(await servizio.getRettificheVolantini(mancante, kit.idGdo)).toEqual([]);

    const richieste = await Promise.all([
      servizio.rettificaVolantino(mancante, kit.idGdo, kit.idRuntime, 'presente'),
      servizio.rettificaVolantino(mancante, kit.idGdo, kit.idRuntime.toUpperCase(), 'presente'),
    ]);
    expect(richieste.map(esito => esito.modificata).sort()).toEqual([false, true]);
    await sincronizza();
    // Un salvataggio dei meta non tocca la presenza rettificata e non la mostra
    await anagrafica.update(mancante, { meta_puntivendita: { anacan: 'codice-importato', [CHIAVE_PRESENZE_VOLANTINI]: {} } });
    await anagrafica.update(altroMancante, { meta_puntivendita: { [CHIAVE_PRESENZE_VOLANTINI]: { [kit.idRuntime]: true } } });
    expect((await consultazione.trovaDellaGdo(kit.idGdo, mancante))?.meta).toEqual({ anacan: 'codice-importato' });

    expect(await servizio.getRettificheVolantini(mancante, kit.idGdo)).toEqual([
      expect.objectContaining({ idKit: kit.idRuntime, nomePromo: 'Promo senza il negozio', tipo: 'presente' }),
    ]);
    expect(await repository.apparizioni(mancante)).toEqual([
      expect.objectContaining({ idKit: kit.idRuntime, rigaStampata: '', localita: null, abbinamento: 'rettifica' }),
    ]);
    expect((await repository.kitDelPuntoVendita(mancante)).map(k => k.idKit)).toEqual([kit.idRuntime]);
    expect((await servizio.getVolantini(mancante, kit.idGdo)).volantini).toEqual([
      expect.objectContaining({ idKit: kit.idRuntime, rigaStampata: '', abbinamento: 'rettifica' }),
    ]);
    expect(await assenze(mancante)).toEqual([]);
    expect((await consultazione.storiaInElenco(kit.idGdo)).map(r => r.id_punto_vendita).sort()).toEqual([stampato, mancante].sort());
    expect(await consultazione.assenzeInElenco(kit.idGdo, '2000-01-01')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id_punto_vendita: mancante, volantini: 1, presenze: 1, assente_ultimo: false }),
    ]));
    expect((await analisi.qualita(kit.idGdo, null, 60)).conStoria).toBe(2);
    // La lista stampata resta com'era; l'altro negozio assente resta assente
    expect((await analisi.listaDelVolantino(kit.idRuntime)).map(r => r.idPuntoVendita)).toEqual([stampato]);
    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 1, abbinate: 1 });
    expect(await repository.apparizioni(altroMancante)).toEqual([]);
    expect(await assenze(altroMancante)).toEqual([expect.objectContaining({ idKit: kit.idRuntime })]);

    // Una coppia ha una rettifica sola: l'assenza prende il posto della presenza, e viceversa
    expect((await servizio.rettificaVolantino(mancante, kit.idGdo, kit.idRuntime, 'assente')).modificata).toBe(true);
    expect((await servizio.getRettificheVolantini(mancante, kit.idGdo)).map(r => r.tipo)).toEqual(['assente']);
    expect(await repository.apparizioni(mancante)).toEqual([]);
    expect(await assenze(mancante)).toEqual([expect.objectContaining({ idKit: kit.idRuntime, rettificata: true })]);
    expect((await servizio.rettificaVolantino(mancante, kit.idGdo, kit.idRuntime, 'presente')).modificata).toBe(true);
    expect((await servizio.getRettificheVolantini(mancante, kit.idGdo)).map(r => r.tipo)).toEqual(['presente']);

    // Annullata, tornano le regole ordinarie: il negozio non è nella lista
    expect((await servizio.rettificaVolantino(mancante, kit.idGdo, kit.idRuntime, null)).modificata).toBe(true);
    expect(await servizio.getRettificheVolantini(mancante, kit.idGdo)).toEqual([]);
    expect(await repository.apparizioni(mancante)).toEqual([]);
    expect(await assenze(mancante)).toEqual([expect.not.objectContaining({ rettificata: true })]);
    expect((await anagrafica.findById(mancante))?.meta_puntivendita).toEqual({ anacan: 'codice-importato' });
  });

  it('trovaKit: la GDO dalla combinazione canale/area, o dal canale se la combinazione non c\'e\'', async () => {
    const kit = await creaKitRuntime({ titolo: 'SS LI 45', nomePromo: 'Volantino 45', statoLavorazione: 'IN_LAVORAZIONE' });

    expect(await repository.trovaKit(kit.idRuntime)).toEqual({
      id: kit.idRuntime, titolo: 'SS LI 45', statoLavorazione: 'IN_LAVORAZIONE', idPromo: kit.idPromo, nomePromo: 'Volantino 45',
      idCanale: kit.idCanale, idArea: kit.idArea, idGdo: kit.idGdo,
    });
    await creaCombinazione(kit);
    expect((await repository.trovaKit(kit.idRuntime))?.idGdo).toBe(kit.idGdo);
    expect(await repository.trovaKit(randomUUID())).toBeNull();
  });

  it('sostituisciRigheKit: le righe nuove prendono il posto di quelle del kit, gli altri kit restano', async () => {
    const kit = await creaKitRuntime();
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    await repository.sostituisciRigheKit(altro.idRuntime, [riga(altro, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' })]);

    await repository.sostituisciRigheKit(kit.idRuntime, [
      riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' }),
      riga(kit, 2, { localita: 'STRUPPA', indirizzo: 'Via Trossarelli 1/F' }),
    ]);
    await repository.sostituisciRigheKit(kit.idRuntime, [riga(kit, 1, { localita: 'SANREMO', indirizzo: 'C.so Nazario Sauro 44' })]);

    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 1, abbinate: 0 });
    expect(await repository.contaRigheKit(altro.idRuntime)).toEqual({ righe: 1, abbinate: 0 });
  });

  it('riabbinamento: solo le righe senza PV; quelle collegate restano finche\' il PV non si elimina', async () => {
    const kit = await creaKitRuntime();
    const combinazione = await creaCombinazione(kit);
    const pra = await creaPuntoVendita(kit, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14', telefono: '010 6197180' });
    await repository.sostituisciRigheKit(kit.idRuntime, [
      riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14', telefono: '010 6197180' }),
      riga(kit, 2, { localita: 'STRUPPA', indirizzo: 'Via Trossarelli 1/F' }),
    ]);
    const [prima, seconda] = await repository.righeDaRiabbinare(kit.idGdo);

    await repository.aggiornaAbbinamenti([{ id: prima.id, idPuntoVendita: pra, abbinamento: 'telefono' }]);

    expect((await repository.righeDaRiabbinare(kit.idGdo)).map(r => r.id)).toEqual([seconda.id]);
    // Solo le righe dei kit indicati
    expect(await repository.righeDaRiabbinare(kit.idGdo, [randomUUID()])).toEqual([]);
    expect((await repository.righeDaRiabbinare(kit.idGdo, [kit.idRuntime])).map(r => r.id)).toEqual([seconda.id]);
    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 2, abbinate: 1 });
    expect(await repository.puntiVenditaGdo(kit.idGdo)).toEqual([{ id: pra, citta: 'Genova', indirizzo: 'Via Murtola 12/14', telefono: '010 6197180' }]);

    // Il PV cambia indirizzo e telefono: la riga resta sua
    await sequelize.query(
      `UPDATE punti_vendita SET indirizzo_puntivendita = 'Via Nuova 3', telefono_puntivendita = '010 0000000' WHERE id_puntivendita = :pra`,
      { replacements: { pra } }
    );
    expect((await repository.righeDaRiabbinare(kit.idGdo)).map(r => r.id)).toEqual([seconda.id]);
    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 2, abbinate: 1 });

    // Eliminato il PV la riga torna senza abbinamento, pronta per il prossimo riabbinamento
    await sequelize.query('DELETE FROM punti_vendita WHERE id_puntivendita = :pra', { replacements: { pra } });
    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 2, abbinate: 0 });
    expect((await repository.righeDaRiabbinare(kit.idGdo)).map(r => [r.id, r.id_punto_vendita, r.abbinamento])).toEqual([
      [prima.id, null, null],
      [seconda.id, null, null],
    ]);
  });

  it('collegamenti fatti a mano: si salvano, si elencano dal piu\' recente, si eliminano; eliminato il PV se ne vanno', async () => {
    const kit = await creaKitRuntime();
    const combinazione = await creaCombinazione(kit);
    const pra = await creaPuntoVendita(kit, combinazione, { citta: 'Genova', indirizzo: 'Via Novella 3', telefono: '010 0000001' });
    const sestri = await creaPuntoVendita(kit, combinazione, { citta: 'Genova', indirizzo: 'Via Sestri 5' });
    await repository.sostituisciRigheKit(kit.idRuntime, [
      riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14', telefono: '010 6197180' }),
      riga(kit, 2, { localita: 'SESTRI', indirizzo: 'Via Sestri 5' }),
    ]);

    const primo = await repository.creaCollegamento({
      idGdo: kit.idGdo, idPuntoVendita: pra, chiavi: ['tel:0106197180', 'ind:PRA|VIA MURTOLA 12 14'], riga: 'PRA - Via Murtola 12/14', creatoDa: 'u1',
    });
    const secondo = await repository.creaCollegamento({
      idGdo: kit.idGdo, idPuntoVendita: sestri, chiavi: ['ind:SESTRI|VIA SESTRI 5'], riga: 'SESTRI - Via Sestri 5', creatoDa: null,
    });
    await sequelize.query(`UPDATE abbinamenti_manuali_pv_volantino SET creato_il = NOW() - INTERVAL '1 day' WHERE id = :id`, { replacements: { id: primo } });

    expect((await repository.regoleCollegamento(kit.idGdo)).map(r => [r.id, r.idPuntoVendita, r.chiavi]).sort()).toEqual([
      [primo, pra, ['tel:0106197180', 'ind:PRA|VIA MURTOLA 12 14']],
      [secondo, sestri, ['ind:SESTRI|VIA SESTRI 5']],
    ].sort());
    expect(await repository.regoleCollegamento(randomUUID())).toEqual([]);

    const pagina = await repository.paginaCollegamenti(kit.idGdo, 1, 0);
    expect(pagina.totale).toBe(2);
    expect(pagina.collegamenti).toEqual([expect.objectContaining({
      id: secondo, idGdo: kit.idGdo, idPuntoVendita: sestri, riga: 'SESTRI - Via Sestri 5',
      puntoVendita: { id: sestri, nome: 'PV Genova', indirizzo: 'Via Sestri 5', citta: 'Genova' },
    })]);
    expect((await repository.paginaCollegamenti(kit.idGdo, 1, 1)).collegamenti.map(c => c.id)).toEqual([primo]);
    expect(await repository.trovaCollegamento(primo)).toMatchObject({ id: primo, idGdo: kit.idGdo, idPuntoVendita: pra });

    // Le chiavi imparate si aggiungono senza doppioni
    await repository.aggiungiChiaviCollegamento(primo, ['ind:PRA|VIA NOVELLA 3', 'tel:0106197180']);
    await repository.aggiungiChiaviCollegamento(primo, []);
    expect((await repository.trovaCollegamento(primo))?.chiavi).toEqual(['ind:PRA|VIA MURTOLA 12 14', 'ind:PRA|VIA NOVELLA 3', 'tel:0106197180']);

    // Le righe collegate a mano, di tutta la GDO o di un PV
    const [rigaPra, rigaSestri] = await repository.righeDaRiabbinare(kit.idGdo);
    await repository.aggiornaAbbinamenti([
      { id: rigaPra.id, idPuntoVendita: pra, abbinamento: 'manuale' },
      { id: rigaSestri.id, idPuntoVendita: sestri, abbinamento: 'indirizzo' },
    ]);
    expect(await repository.righeCollegateAMano(kit.idGdo)).toEqual([{
      id: rigaPra.id, idPuntoVendita: pra, riga: 'PRA - Via Murtola 12/14', localita: 'PRA',
      chiaveIndirizzo: chiaveIndirizzo('Via Murtola 12/14'), chiaveTelefono: chiaveTelefono('010 6197180'),
      // Canale e area del kit: un collegamento vale solo per la combinazione del suo PV
      combinazione: `${kit.idCanale}|${kit.idArea}`.toLowerCase(), idCanale: kit.idCanale, idArea: kit.idArea, abbinamento: 'manuale',
    }]);
    expect(await repository.righeCollegateAMano(kit.idGdo, sestri)).toEqual([]);

    await repository.eliminaCollegamento(secondo);
    expect(await repository.trovaCollegamento(secondo)).toBeNull();

    // Eliminato il PV, il suo collegamento se ne va e la riga resta senza PV
    await sequelize.query('DELETE FROM punti_vendita WHERE id_puntivendita = :pra', { replacements: { pra } });
    expect(await repository.regoleCollegamento(kit.idGdo)).toEqual([]);
    expect((await repository.righeDaRiabbinare(kit.idGdo)).map(r => [r.riga, r.id_punto_vendita])).toEqual([['PRA - Via Murtola 12/14', null]]);
  });

  it('cambio del collegamento: collegamento e righe insieme, o niente; la combinazione del PV nelle regole', async () => {
    const kit = await creaKitRuntime();
    const combinazione = await creaCombinazione(kit);
    const pra = await creaPuntoVendita(kit, combinazione, { citta: 'Genova', indirizzo: 'Via Novella 3' });
    const altro = await creaPuntoVendita(kit, combinazione, { citta: 'Genova', indirizzo: 'Via Pra 1' });
    await repository.sostituisciRigheKit(kit.idRuntime, [
      riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14', telefono: '010 6197180' }),
      riga(kit, 2, { localita: 'SESTRI', indirizzo: 'Via Sestri 5' }),
    ]);
    const [rigaPra, rigaSestri] = await repository.righeDaRiabbinare(kit.idGdo);
    expect(rigaPra).toMatchObject({ id_canale: kit.idCanale, id_area: kit.idArea });
    const primo = await repository.creaCollegamento({ idGdo: kit.idGdo, idPuntoVendita: pra, chiavi: ['tel:0106197180'], riga: 'PRA', creatoDa: 'u1' });
    const doppio = await repository.creaCollegamento({ idGdo: kit.idGdo, idPuntoVendita: pra, chiavi: ['ind:PRA|VIA MURTOLA 12 14'], riga: 'PRA', creatoDa: 'u1' });
    await repository.aggiornaAbbinamenti([
      { id: rigaPra.id, idPuntoVendita: pra, abbinamento: 'manuale' },
      { id: rigaSestri.id, idPuntoVendita: pra, abbinamento: 'indirizzo' },
    ]);
    expect((await repository.regoleCollegamento(kit.idGdo))[0].combinazione).toBe(`${kit.idCanale}|${kit.idArea}`.toLowerCase());
    expect((await repository.righeDelPuntoVendita(kit.idGdo, pra)).map(r => [r.id, r.abbinamento])).toEqual([[rigaPra.id, 'manuale'], [rigaSestri.id, 'indirizzo']]);

    // Un PV che non esiste: la chiave esterna rifiuta le righe e il collegamento resta com'era
    await expect(repository.cambiaCollegamento({
      idCollegamento: primo, daEliminare: [doppio], idGdo: kit.idGdo, idPuntoVendita: altro, chiavi: ['tel:0106197180'], riga: 'PRA', creatoDa: 'u2',
      cambi: [{ id: rigaPra.id, idPuntoVendita: randomUUID(), abbinamento: 'manuale' }],
    })).rejects.toThrow();
    expect((await repository.trovaCollegamento(primo))?.idPuntoVendita).toBe(pra);
    expect(await repository.trovaCollegamento(doppio)).not.toBeNull();

    const id = await repository.cambiaCollegamento({
      idCollegamento: primo, daEliminare: [doppio], idGdo: kit.idGdo, idPuntoVendita: altro,
      chiavi: ['ind:PRA|VIA MURTOLA 12 14', 'tel:0106197180'], riga: 'PRA', creatoDa: 'u2',
      cambi: [{ id: rigaPra.id, idPuntoVendita: altro, abbinamento: 'manuale' }, { id: rigaSestri.id, idPuntoVendita: null, abbinamento: null }],
    });

    expect(id).toBe(primo);
    expect(await repository.trovaCollegamento(primo)).toMatchObject({ idPuntoVendita: altro, chiavi: ['ind:PRA|VIA MURTOLA 12 14', 'tel:0106197180'] });
    expect(await repository.trovaCollegamento(doppio)).toBeNull();
    expect((await repository.righeDelPuntoVendita(kit.idGdo, altro)).map(r => r.id)).toEqual([rigaPra.id]);
    expect((await repository.righeDaRiabbinare(kit.idGdo)).map(r => r.id)).toEqual([rigaSestri.id]);

    // Senza collegamento da aggiornare se ne crea uno
    const nuovo = await repository.cambiaCollegamento({
      idCollegamento: null, daEliminare: [], idGdo: kit.idGdo, idPuntoVendita: pra, chiavi: ['ind:SESTRI|VIA SESTRI 5'], riga: 'SESTRI', creatoDa: null,
      cambi: [{ id: rigaSestri.id, idPuntoVendita: pra, abbinamento: 'manuale' }],
    });
    expect(await repository.trovaCollegamento(nuovo)).toMatchObject({ idPuntoVendita: pra, riga: 'SESTRI' });

    const nomi = await repository.nomiCanaliAree(kit.idGdo);
    expect(nomi.canali.get(kit.idCanale.toLowerCase())).toBe('Superstore');
    expect(nomi.aree.get(kit.idArea.toLowerCase())).toBe('Toscana');
  });

  it('posizioni delle righe: la ricerca salva e aggiorna, ma non tocca una posizione corretta a mano', async () => {
    const posizioni = new PosizioniRigheRepository();
    const kit = await creaKitRuntime();

    await posizioni.salvaRicerca(kit.idGdo, 'ind:PRA|VIA MURTOLA 12 14', { ricerca: 'Via Murtola, PRA', lat: 44.4281, lon: 8.7836, precisione: 'via', errore: null }, 'u1');
    await posizioni.salvaRicerca(kit.idGdo, 'loc:ALASSIO', { ricerca: null, lat: null, lon: null, precisione: 'non_trovata', errore: 'HTTP 429' }, 'u1');
    expect(await posizioni.posizioni(kit.idGdo)).toEqual(new Map([
      ['ind:PRA|VIA MURTOLA 12 14', expect.objectContaining({ lat: 44.4281, lon: 8.7836, precisione: 'via', fonte: 'nominatim', errore: null })],
      ['loc:ALASSIO', expect.objectContaining({ lat: null, lon: null, precisione: 'non_trovata', errore: 'HTTP 429' })],
    ]));

    // Una nuova ricerca aggiorna
    await posizioni.salvaRicerca(kit.idGdo, 'loc:ALASSIO', { ricerca: 'ALASSIO', lat: 44.0, lon: 8.17, precisione: 'comune', errore: null }, 'u1');
    expect((await posizioni.posizioni(kit.idGdo)).get('loc:ALASSIO')).toMatchObject({ precisione: 'comune', errore: null });

    // Corretta a mano: vince e una ricerca successiva non la tocca
    const corretta = await posizioni.correggi(kit.idGdo, 'ind:PRA|VIA MURTOLA 12 14', { lat: 44.42801, lon: 8.78412 }, 'u2');
    expect(corretta).toMatchObject({ chiave: 'ind:PRA|VIA MURTOLA 12 14', lat: 44.42801, lon: 8.78412, fonte: 'manuale', precisione: 'civico' });
    await posizioni.salvaRicerca(kit.idGdo, 'ind:PRA|VIA MURTOLA 12 14', { ricerca: 'x', lat: 1, lon: 1, precisione: 'via', errore: null }, 'u1');
    expect((await posizioni.posizioni(kit.idGdo)).get('ind:PRA|VIA MURTOLA 12 14')).toMatchObject({ lat: 44.42801, fonte: 'manuale' });

    // Per GDO
    expect(await posizioni.posizioni(randomUUID())).toEqual(new Map());
  });

  it('eliminato il kit, le sue righe se ne vanno', async () => {
    const kit = await creaKitRuntime();
    await repository.sostituisciRigheKit(kit.idRuntime, [riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' })]);

    await sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: kit.idRuntime } });

    expect(await repository.contaRigheKit(kit.idRuntime)).toEqual({ righe: 0, abbinate: 0 });
  });

  it('storia: apparizioni dalla piu\' vecchia, senza kit eliminati ne\' promo eliminate, coi giorni del calendario italiano', async () => {
    const primo = await creaKitRuntime({ validitaDal: giorno('2022-01-06'), validitaAl: giorno('2022-01-12'), titolo: 'SS LI 1' });
    const secondo = await creaKitRuntime({ stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-13'), validitaAl: giorno('2022-01-19'), titolo: 'SS LI 2' });
    const altraArea = await creaKitRuntime({ promo: { idGdo: primo.idGdo, idPromo: primo.idPromo }, titolo: 'SS altra area' });
    const altroCanale = await creaKitRuntime({ promo: { idGdo: primo.idGdo, idPromo: primo.idPromo }, titolo: 'Altro canale TO' });
    await sequelize.query('UPDATE runtime_kit SET id_canale = :idCanale WHERE id = :idKit', {
      replacements: { idCanale: primo.idCanale, idKit: altraArea.idRuntime },
    });
    await sequelize.query('UPDATE runtime_kit SET id_area = :idArea WHERE id = :idKit', {
      replacements: { idArea: primo.idArea, idKit: altroCanale.idRuntime },
    });
    const eliminato = await creaKitRuntime({ stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-20'), statoLavorazione: 'ELIMINATO' });
    const promoEliminata = await creaKitRuntime({ stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-27'), statoPromo: 'ELIMINATA' });
    const combinazione = await creaCombinazione(primo);
    const pra = await creaPuntoVendita(primo, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14' });
    for (const kit of [secondo, primo, altraArea, altroCanale, eliminato, promoEliminata]) {
      await repository.sostituisciRigheKit(kit.idRuntime, [riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' })]);
    }
    const righe = await repository.righeDaRiabbinare(primo.idGdo);
    await repository.aggiornaAbbinamenti(righe.map(r => ({ id: r.id, idPuntoVendita: pra, abbinamento: 'probabile' as const })));

    const apparizioni = await repository.apparizioni(pra);

    expect(apparizioni.map(a => [a.idKit, a.data])).toEqual([[primo.idRuntime, '2022-01-06'], [secondo.idRuntime, '2022-01-13']]);
    expect(apparizioni[0]).toMatchObject({
      titoloKit: 'SS LI 1',
      promo: { id: primo.idPromo, nome: 'Promo di prova', stato: 'VALIDA', validitaDal: '2022-01-06', validitaAl: '2022-01-12' },
      canale: { id: primo.idCanale, nome: 'Superstore' },
      area: { id: primo.idArea, nome: 'Toscana' },
      rigaStampata: 'PRA - Via Murtola 12/14',
      chiaveIndirizzo: 'VIA MURTOLA 12 14',
      abbinamento: 'probabile',
    });
    expect(await repository.trovaPuntoVendita(pra)).toEqual({
      id: pra, idGdo: primo.idGdo, nome: 'PV Genova', citta: 'Genova', indirizzo: 'Via Murtola 12/14', telefono: null,
      // La combinazione del PV: si collega a mano solo a righe dei suoi volantini
      idCanale: primo.idCanale, nomeCanale: 'Superstore', idArea: primo.idArea, nomeArea: 'Toscana',
    });
  });

  it('insegne nel tempo: tutti i volantini del PV una volta per kit, anche di altre aree, senza kit eliminati', async () => {
    const primo = await creaKitRuntime({ validitaDal: giorno('2025-01-09'), validitaAl: giorno('2025-01-22') });
    // Una promo sua nella stessa GDO: le date del volantino sono quelle della promo
    const altraArea = await creaKitRuntime({ idGdo: primo.idGdo, validitaDal: giorno('2026-09-24'), validitaAl: giorno('2026-10-07') });
    await sequelize.query('UPDATE runtime_kit SET id_canale = :idCanale WHERE id = :idKit', {
      replacements: { idCanale: primo.idCanale, idKit: altraArea.idRuntime },
    });
    const eliminato = await creaKitRuntime({ stessaCombinazioneDi: primo, validitaDal: giorno('2025-02-06'), statoLavorazione: 'ELIMINATO' });
    const combinazione = await creaCombinazione(primo);
    const pra = await creaPuntoVendita(primo, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14' });
    for (const kit of [primo, altraArea, eliminato]) {
      // Il PV due volte nella stessa lista: il kit conta una volta
      await repository.sostituisciRigheKit(kit.idRuntime, [
        riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' }),
        riga(kit, 2, { localita: 'PRA', indirizzo: 'Via Murtola 12-14' }),
      ]);
    }
    const righe = await repository.righeDaRiabbinare(primo.idGdo);
    await repository.aggiornaAbbinamenti(righe.map(r => ({ id: r.id, idPuntoVendita: pra, abbinamento: 'indirizzo' as const })));

    const kit = await repository.kitDelPuntoVendita(pra);

    expect([...kit].sort((a, b) => a.data.localeCompare(b.data))).toEqual([
      { idKit: primo.idRuntime, data: '2025-01-09', al: '2025-01-22', canale: { id: primo.idCanale, nome: 'Superstore' }, area: { id: primo.idArea, nome: 'Toscana' } },
      { idKit: altraArea.idRuntime, data: '2026-09-24', al: '2026-10-07', canale: { id: primo.idCanale, nome: 'Superstore' }, area: expect.objectContaining({ id: altraArea.idArea }) },
    ]);
    // La storia resta della sola combinazione del PV (le apparizioni sono una per riga stampata)
    expect([...new Set((await repository.apparizioni(pra)).map(a => a.idKit))]).toEqual([primo.idRuntime]);
  });

  it('volantini successivi della stessa insegna e area con la lista registrata, senza il PV', async () => {
    const primo = await creaKitRuntime({ validitaDal: giorno('2022-01-06') });
    const senzaPv = await creaKitRuntime({
      stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-13'), validitaAl: giorno('2022-01-19'), nomePromo: 'Promo del 13 gennaio',
    });
    await creaKitRuntime({ stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-20') }); // lista non registrata: non conta
    const altraInsegna = await creaKitRuntime({ validitaDal: giorno('2022-01-27'), promo: { idGdo: primo.idGdo, idPromo: senzaPv.idPromo } });
    const combinazione = await creaCombinazione(primo);
    const pra = await creaPuntoVendita(primo, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14' });
    await repository.sostituisciRigheKit(senzaPv.idRuntime, [riga(senzaPv, 1, { localita: 'STRUPPA', indirizzo: 'Via Trossarelli 1/F' })]);
    await repository.sostituisciRigheKit(altraInsegna.idRuntime, [riga(altraInsegna, 1, { localita: 'STRUPPA', indirizzo: 'Via Trossarelli 1/F' })]);

    const senza = await repository.volantiniSenzaPuntoVendita({
      idPuntoVendita: pra, idGdo: primo.idGdo, idCanale: primo.idCanale, idArea: primo.idArea, dopo: '2022-01-06',
    });

    // Con le date di validita' e la promo, per le assenze della scheda del PV
    expect(senza).toEqual([{
      idKit: senzaPv.idRuntime, data: '2022-01-13', dal: '2022-01-13', al: '2022-01-19', promo: { id: senzaPv.idPromo, nome: 'Promo del 13 gennaio' },
    }]);
  });

  it('senza la data, anche i volantini precedenti della stessa insegna e area senza il PV', async () => {
    const primo = await creaKitRuntime({ validitaDal: giorno('2022-01-06') });
    const prima = await creaKitRuntime({
      stessaCombinazioneDi: primo, validitaDal: giorno('2021-12-09'), validitaAl: giorno('2021-12-22'), nomePromo: 'Promo del 9 dicembre',
    });
    const dopo = await creaKitRuntime({
      stessaCombinazioneDi: primo, validitaDal: giorno('2022-01-13'), validitaAl: giorno('2022-01-19'), nomePromo: 'Promo del 13 gennaio',
    });
    const combinazione = await creaCombinazione(primo);
    const pra = await creaPuntoVendita(primo, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14' });
    for (const kit of [prima, dopo]) {
      await repository.sostituisciRigheKit(kit.idRuntime, [riga(kit, 1, { localita: 'STRUPPA', indirizzo: 'Via Trossarelli 1/F' })]);
    }
    const criteri = { idPuntoVendita: pra, idGdo: primo.idGdo, idCanale: primo.idCanale, idArea: primo.idArea };

    expect((await repository.volantiniSenzaPuntoVendita(criteri)).map(v => [v.idKit, v.dal, v.promo.nome])).toEqual([
      [prima.idRuntime, '2021-12-09', 'Promo del 9 dicembre'],
      [dopo.idRuntime, '2022-01-13', 'Promo del 13 gennaio'],
    ]);
    // Con la data restano le sole edizioni successive (la storia dell'elenco)
    expect((await repository.volantiniSenzaPuntoVendita({ ...criteri, dopo: '2022-01-06' })).map(v => v.idKit)).toEqual([dopo.idRuntime]);
  });

  it('volantini del PV dal piu\' recente, a pagine, solo nella combinazione corrente, col PDF e le referenze', async () => {
    const vecchio = await creaKitRuntime({ validitaDal: giorno('2022-01-06'), titolo: 'SS LI vecchio' });
    const recente = await creaKitRuntime({ stessaCombinazioneDi: vecchio, validitaDal: giorno('2023-05-04'), titolo: 'SS LI recente' });
    const altraArea = await creaKitRuntime({ promo: { idGdo: vecchio.idGdo, idPromo: vecchio.idPromo }, titolo: 'SS altra area' });
    const altroCanale = await creaKitRuntime({ promo: { idGdo: vecchio.idGdo, idPromo: vecchio.idPromo }, titolo: 'Altro canale TO' });
    await sequelize.query('UPDATE runtime_kit SET id_canale = :idCanale WHERE id = :idKit', {
      replacements: { idCanale: vecchio.idCanale, idKit: altraArea.idRuntime },
    });
    await sequelize.query('UPDATE runtime_kit SET id_area = :idArea WHERE id = :idKit', {
      replacements: { idArea: vecchio.idArea, idKit: altroCanale.idRuntime },
    });
    const combinazione = await creaCombinazione(vecchio);
    const pra = await creaPuntoVendita(vecchio, combinazione, { citta: 'Genova', indirizzo: 'Via Murtola 12/14' });
    const vol = await creaTipoExport('VOL');
    const idPdf = await creaFile({ nome: 'SS LI recente.pdf', idRuntime: recente.idRuntime, tipoExport: vol, idOlimpoCloud: 'olimpo-recente', mime: 'application/pdf' });
    await creaFile({ nome: 'senza-olimpo.pdf', idRuntime: vecchio.idRuntime, tipoExport: vol });
    await creaReferenza(recente, { codice: '4969665' });
    await creaReferenza(recente, { codice: '1404871' });
    for (const kit of [vecchio, recente, altraArea, altroCanale]) {
      // Il PV due volte nella stessa lista conta una volta
      await repository.sostituisciRigheKit(kit.idRuntime, [
        riga(kit, 1, { localita: 'PRA', indirizzo: 'Via Murtola 12/14' }),
        riga(kit, 2, { localita: 'PRA', indirizzo: 'Via Murtola 12-14' }),
      ]);
    }
    const righe = await repository.righeDaRiabbinare(vecchio.idGdo);
    await repository.aggiornaAbbinamenti(righe.map(r => ({ id: r.id, idPuntoVendita: pra, abbinamento: 'indirizzo' as const })));

    const prima = await repository.paginaVolantini(pra, 1, 0);
    const seconda = await repository.paginaVolantini(pra, 1, 1);

    expect(prima.totale).toBe(2);
    expect(prima.volantini).toEqual([expect.objectContaining({
      idKit: recente.idRuntime,
      titoloKit: 'SS LI recente',
      rigaStampata: 'PRA - Via Murtola 12/14',
      abbinamento: 'indirizzo',
      numeroReferenze: 2,
      pdf: { idFile: idPdf, idOlimpoCloud: 'olimpo-recente', nome: 'SS LI recente.pdf', pagine: null },
    })]);
    expect(seconda.volantini).toEqual([expect.objectContaining({ idKit: vecchio.idRuntime, numeroReferenze: 0, pdf: null })]);
  });
});
