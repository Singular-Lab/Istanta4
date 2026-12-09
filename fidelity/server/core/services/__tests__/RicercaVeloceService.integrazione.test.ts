import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PERMESSI } from '../../../../lib/accessi/catalogo';
import { STATO_ORDINI_STAMPA, TIPO_UTENTI } from '../../../../lib/enums';
import type { RispostaRicercaVeloce } from '../../../../lib/ricercaVeloce';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo, creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import type { AmbitoGdo, ContestoAccesso } from '../../accessi/contestoAccesso';
import { RisolutoreAccessi } from '../../accessi/RisolutoreAccessi';
import { sequelize } from '../../db/SequelizeConnector';
import { RicercaVeloceService } from '../RicercaVeloceService';

/** Permessi per tipo di utente: l'operatore apre tutte le pagine dei risultati, Marketing solo i volantini. */
const PERMESSI_PER_TIPO: Partial<Record<TIPO_UTENTI, string[]>> = {
  [TIPO_UTENTI.GDO]: [PERMESSI.PROMO.VISUALIZZA, PERMESSI.MATERIALI.VISUALIZZA, PERMESSI.ORDINI_STAMPA.VISUALIZZA, PERMESSI.GDO.VISUALIZZA],
  [TIPO_UTENTI.MARKETING]: [PERMESSI.MATERIALI.VISUALIZZA],
  [TIPO_UTENTI.GUEST]: [],
};

const fontePermessi = {
  findPermessiPerRuolo: async (tipo: TIPO_UTENTI, idRuolo?: string) =>
    idRuolo ? [] : (PERMESSI_PER_TIPO[tipo] ?? []).map(codice => ({ codice, abilitato: true })),
  findPermessiOverrideGdo: async () => [],
};

const contesto = (tipo: TIPO_UTENTI, idGdo: string | null): ContestoAccesso => ({
  idUtente: randomUUID(),
  tipo,
  idGdo,
  idRuoloGdo: null,
  superadmin: tipo === TIPO_UTENTI.SUPERADMIN,
});

// La ricerca veloce della barra in alto su PostgreSQL: contenuti della GDO della sessione, ciascun
// gruppo solo con il permesso della pagina che apre i risultati, senza cache fra una chiamata e l'altra.
describeConDatabase('RicercaVeloceService: contenuti della GDO filtrati con i permessi delle pagine', () => {
  usaDatabase();
  const risolutore = new RisolutoreAccessi(fontePermessi as never, async () => 1);
  const servizio = new RicercaVeloceService((chi, percorso) => risolutore.puoAprire(chi, percorso));

  const cercaCome = (tipo: TIPO_UTENTI, idGdo: string | null, testo: string, ambito?: AmbitoGdo): Promise<RispostaRicercaVeloce> =>
    servizio.cerca(testo, { contesto: contesto(tipo, idGdo), ambito: ambito ?? (idGdo ? { idGdo } : 'tutte') });

  const totali = (risposta: RispostaRicercaVeloce) =>
    Object.fromEntries(Object.entries(risposta.gruppi).map(([gruppo, { totale }]) => [gruppo, totale]));

  const NESSUN_RISULTATO = { promozioni: 0, kit: 0, ordiniStampa: 0, volantini: 0, puntiVendita: 0 };

  async function creaUtente(): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:id, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { id, email: `${id}@esempio.it` } }
    );
    return id;
  }

  async function creaOrdine(idPromo: string, stato: STATO_ORDINI_STAMPA): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO ordini_stampa (id_ordinistampa, idutente_ordinistampa, id_promo_ordinistampa, stato_ordinistampa,
         data_di_conferma_ordinistampa, createdat, updatedat)
       VALUES (:id, :idUtente, :idPromo, :stato, NOW(), NOW(), NOW())`,
      { replacements: { id, idUtente: await creaUtente(), idPromo, stato } }
    );
    return id;
  }

  async function creaPuntoVendita(kit: KitDiProva, dati: { nome: string; citta: string; indirizzo: string; provincia: string }): Promise<string> {
    const idCombinazione = randomUUID();
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (:id, :idGdo, :idCanale, :idArea, 'ATTIVO', NOW(), NOW())`,
      { replacements: { id: idCombinazione, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea } }
    );
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO punti_vendita (id_puntivendita, nome_puntivendita, citta_puntivendita, cap_puntivendita, indirizzo_puntivendita,
         provincia_puntivendita, id_combinazione_canale_area_puntivendita, id_gdo_puntivendita, createdat, updatedat)
       VALUES (:id, :nome, :citta, '47121', :indirizzo, :provincia, :idCombinazione, :idGdo, NOW(), NOW())`,
      { replacements: { id, ...dati, idCombinazione, idGdo: kit.idGdo } }
    );
    return id;
  }

  beforeEach(async () => {
    await svuotaTabelle('utenti', 'gdo', 'promo', 'formati', 'ordini_stampa', 'punti_vendita', 'combinazione_canale_area');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('chi consulta soltanto (materiali.visualizza senza promo.visualizza) trova il volantino pubblicato ma non la promozione', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Natale 2026', statoPromo: 'VALIDA', statoLavorazione: 'PUBBLICATO' });

    const consultazione = await cercaCome(TIPO_UTENTI.MARKETING, kit.idGdo, 'natale');

    expect(totali(consultazione)).toEqual({ ...NESSUN_RISULTATO, volantini: 1 });
    expect(consultazione.gruppi.volantini.risultati).toEqual([{
      id: `${kit.idPromo}|${kit.idCanale}|${kit.idArea}`,
      titolo: 'Natale 2026, Superstore Toscana',
      descrizione: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4}-\d{2}\/\d{2}\/\d{4}$/),
      codice: null,
      percorso: `/volantini/promozioni/${kit.idPromo}?canale=${kit.idCanale}&area=${kit.idArea}`,
    }]);
    // Chi apre le promozioni la trova anche fra le promozioni
    const operatore = await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, 'natale');
    expect(operatore.gruppi.promozioni.risultati.map(r => r.titolo)).toEqual(['Natale 2026']);
  });

  it('le promo di un\'altra GDO non compaiono', async () => {
    const mia = await creaKitRuntime({ nomePromo: 'Pasqua in casa', statoPromo: 'IN_LAVORAZIONE', statoLavorazione: 'IN_LAVORAZIONE' });
    const altra = await creaKitRuntime({ nomePromo: 'Pasqua in famiglia', statoPromo: 'IN_LAVORAZIONE', statoLavorazione: 'IN_LAVORAZIONE' });

    const risposta = await cercaCome(TIPO_UTENTI.GDO, mia.idGdo, 'pasqua');

    expect(risposta.gruppi.promozioni.risultati.map(r => r.id)).toEqual([mia.idPromo]);
    expect(risposta.gruppi.kit.risultati.map(r => r.id)).toEqual([mia.idRuntime]);
    expect(JSON.stringify(risposta)).not.toContain(altra.idPromo);
  });

  it('un kit volantino In revisione non e\' fra i volantini, ma fra i kit in lavorazione', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Speciale grigliata', statoPromo: 'IN_LAVORAZIONE', statoLavorazione: 'IN_REVISIONE' });

    const risposta = await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, 'grigliata');

    expect(risposta.gruppi.volantini).toEqual({ risultati: [], totale: 0 });
    expect(risposta.gruppi.kit.risultati).toEqual([expect.objectContaining({ id: kit.idRuntime, descrizione: 'In revisione' })]);
  });

  it('una promo eliminata non compare in nessun gruppo', async () => {
    const pubblicato = await creaKitRuntime({ nomePromo: 'Promo cancellata', statoPromo: 'ELIMINATA', statoLavorazione: 'PUBBLICATO' });
    const promo = { idGdo: pubblicato.idGdo, idPromo: pubblicato.idPromo };
    await creaKitRuntime({ promo, statoLavorazione: 'IN_LAVORAZIONE' });
    await creaOrdine(pubblicato.idPromo, STATO_ORDINI_STAMPA.IN_REVISIONE);

    expect(totali(await cercaCome(TIPO_UTENTI.GDO, pubblicato.idGdo, 'cancellata'))).toEqual(NESSUN_RISULTATO);
    expect(totali(await cercaCome(TIPO_UTENTI.SUPERADMIN, null, 'cancellata'))).toEqual(NESSUN_RISULTATO);
  });

  it('una promo archiviata apre lo storico, una in corso la pagina delle promozioni in corso', async () => {
    const archiviata = await creaKitRuntime({ nomePromo: 'Autunno 2025', statoPromo: 'ARCHIVIATA' });
    const inCorso = await creaKitRuntime({ idGdo: archiviata.idGdo, nomePromo: 'Autunno 2026', statoPromo: 'PIANIFICATA' });

    const { promozioni } = (await cercaCome(TIPO_UTENTI.GDO, archiviata.idGdo, 'autunno')).gruppi;

    expect(promozioni.risultati.map(r => [r.titolo, r.percorso])).toEqual(expect.arrayContaining([
      ['Autunno 2025', `/promozioni/storico/dettagli/${archiviata.idPromo}`],
      ['Autunno 2026', `/promozioni/in-corso/dettagli/${inCorso.idPromo}`],
    ]));
    expect(promozioni.risultati.find(r => r.id === archiviata.idPromo)?.descrizione).toMatch(/^Archiviata, \d{2}\/\d{2}\/\d{4}-\d{2}\/\d{2}\/\d{4}$/);
  });

  it('il kit in lavorazione si trova con il nome leggibile ("superstore emilia") e con il titolo tecnico', async () => {
    const kit = await creaKitRuntime({
      nomePromo: 'P2620 Natale', statoPromo: 'IN_LAVORAZIONE', statoLavorazione: 'IN_LAVORAZIONE', titolo: 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY',
    });
    await sequelize.query('UPDATE aree SET nome_aree = \'Emilia\' WHERE id_aree = :id', { replacements: { id: kit.idArea } });

    const perNome = await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, 'superstore emilia');

    expect(perNome.gruppi.kit).toEqual({
      risultati: [{
        id: kit.idRuntime,
        titolo: 'P2620 Natale, Volantino, Superstore Emilia',
        descrizione: 'In lavorazione',
        codice: 'VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY',
        percorso: `/promozioni/in-corso/dettagli/${kit.idPromo}/kits/${kit.idRuntime}`,
      }],
      totale: 1,
    });
    expect((await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, 'sscncy_ssem')).gruppi.kit.risultati.map(r => r.id)).toEqual([kit.idRuntime]);
  });

  it('il punto vendita si trova per citta\', con e senza accento', async () => {
    const kit = await creaKitRuntime();
    const id = await creaPuntoVendita(kit, { nome: 'Conad Centro', citta: 'Forlì', indirizzo: 'Via Roma 1', provincia: 'FC' });

    for (const testo of ['forli', 'Forlì', 'FORLI']) {
      expect((await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, testo)).gruppi.puntiVendita).toEqual({
        risultati: [{ id, titolo: 'Conad Centro', descrizione: 'Via Roma 1, Forlì (FC)', codice: null, percorso: `/punti-vendita/${id}` }],
        totale: 1,
      });
    }
  });

  it('una promo creata dopo una ricerca compare alla ricerca successiva: niente cache', async () => {
    const idGdo = await creaGdo();

    expect((await cercaCome(TIPO_UTENTI.GDO, idGdo, 'estate')).gruppi.promozioni.totale).toBe(0);
    const kit = await creaKitRuntime({ idGdo, nomePromo: 'Estate 2027', statoPromo: 'PIANIFICATA', statoLavorazione: 'IN_LAVORAZIONE' });

    expect((await cercaCome(TIPO_UTENTI.GDO, idGdo, 'estate')).gruppi.promozioni.risultati.map(r => r.id)).toEqual([kit.idPromo]);
  });

  it('il Superadmin senza GDO cerca nelle promo di tutte le GDO', async () => {
    const prima = await creaKitRuntime({ nomePromo: 'Black Friday Nord', statoPromo: 'VALIDA' });
    const seconda = await creaKitRuntime({ nomePromo: 'Black Friday Sud', statoPromo: 'VALIDA' });

    const risposta = await cercaCome(TIPO_UTENTI.SUPERADMIN, null, 'black friday');

    expect(risposta.gruppi.promozioni.risultati.map(r => r.id).sort()).toEqual([prima.idPromo, seconda.idPromo].sort());
    expect(risposta.gruppi.volantini.totale).toBe(2);
  });

  it('un Guest senza permessi non riceve dati, e il database non si interroga', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Saldi invernali', statoPromo: 'VALIDA' });
    const query = vi.spyOn(sequelize, 'query');

    const risposta = await cercaCome(TIPO_UTENTI.GUEST, kit.idGdo, 'saldi');

    expect(totali(risposta)).toEqual(NESSUN_RISULTATO);
    expect(query).not.toHaveBeenCalled();
  });

  it('con un solo carattere i gruppi sono vuoti, senza leggere il database; senza sessione o senza GDO nessun dato', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Natale 2026', statoPromo: 'VALIDA' });
    const query = vi.spyOn(sequelize, 'query');

    const risposta = await cercaCome(TIPO_UTENTI.SUPERADMIN, null, '  n  ');

    expect(risposta.testo).toBe('n');
    expect(totali(risposta)).toEqual(NESSUN_RISULTATO);
    expect(totali(await servizio.cerca('natale', { contesto: null, ambito: { idGdo: kit.idGdo } }))).toEqual(NESSUN_RISULTATO);
    expect(totali(await cercaCome(TIPO_UTENTI.GDO, null, 'natale', 'nessuna'))).toEqual(NESSUN_RISULTATO);
    expect(query).not.toHaveBeenCalled();
  });

  it('al massimo 8 risultati per gruppo con il totale, prima chi inizia con il testo', async () => {
    const idGdo = await creaGdo();
    await creaKitRuntime({ idGdo, nomePromo: 'Grande offerta speciale', statoPromo: 'VALIDA' });
    for (let i = 1; i <= 9; i++) await creaKitRuntime({ idGdo, nomePromo: `Speciale ${i}`, statoPromo: 'VALIDA' });

    const { promozioni } = (await cercaCome(TIPO_UTENTI.GDO, idGdo, 'speciale')).gruppi;

    expect(promozioni.totale).toBe(10);
    expect(promozioni.risultati).toHaveLength(8);
    expect(promozioni.risultati.every(r => r.titolo.startsWith('Speciale'))).toBe(true);
  });

  it('gli ordini di stampa: completato apre il dettaglio dei completati, gli altri la revisione', async () => {
    const kit = await creaKitRuntime({ nomePromo: 'Fiera del bianco', statoPromo: 'IN_LAVORAZIONE' });
    const altra = await creaKitRuntime({ idGdo: kit.idGdo, nomePromo: 'Fiera del vino', statoPromo: 'VALIDA' });
    const inCorso = await creaOrdine(kit.idPromo, STATO_ORDINI_STAMPA.REVISIONATO);
    const completato = await creaOrdine(altra.idPromo, STATO_ORDINI_STAMPA.FINITO);

    const { ordiniStampa } = (await cercaCome(TIPO_UTENTI.GDO, kit.idGdo, 'fiera')).gruppi;

    expect(ordiniStampa.risultati.map(r => [r.titolo, r.descrizione, r.percorso]).sort()).toEqual([
      ['Ordine di stampa, Fiera del bianco', 'Revisionato', `/ods-in-corso/revisione?id=${inCorso}`],
      ['Ordine di stampa, Fiera del vino', 'Completato', `/ods-completati/dettagli?id=${completato}`],
    ]);
  });
});
