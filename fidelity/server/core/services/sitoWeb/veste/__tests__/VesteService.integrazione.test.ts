import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import { STILE_PREDEFINITO } from '../../../../../../lib/sitoWeb/tipi';
import type { ElementiPagina } from '../../../../../../lib/sitoWeb/veste/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, type KitDiProva } from '../../../../../__tests__/integrazione/dati';

// Il giro intero sul database, con le sole risposte di Olimpo finte: letto, corretto a mano, riconosciuto.
const finti = vi.hoisted(() => ({ cliente: null as string | null, elementiPagina: vi.fn(), estrattoPagina: vi.fn(), emitToClients: vi.fn() }));

vi.mock('../../../configPerGdo', () => ({ idGdoCliente: async () => finti.cliente }));
vi.mock('../../../../../ws-server', () => ({ emitToClients: finti.emitToClients }));
vi.mock('../../../../http/olimpoVeste', async importOriginal => ({
  ...(await importOriginal<object>()), elementiPagina: finti.elementiPagina, estrattoPagina: finti.estrattoPagina,
}));

import { sequelize } from '../../../../db/SequelizeConnector';
import { ErroreRispostaOlimpo } from '../../../../http/olimpo';
import { SitoWebGdo } from '../../../../models';
import { pdfDeiKit } from '../../../../repositories/InsightVolantinoRepository';
import { vestiDeiKit } from '../../../../repositories/VesteWebRepository';
import { improntaDelPdf } from '../../offerteWeb';
import { VesteService } from '../VesteService';
import { estratto, fondo, pagina, titolo } from './dati';

/** Un titolo che contiene cifre: da solo resta un dubbio. */
const COPERTINA = pagina(fondo(0), titolo(1, { tipo: 'testo', lettere: 12, cifre: true }));

describeConDatabase('la veste di un volantino, dal PDF al sito', () => {
  usaDatabase();

  let kit: KitDiProva;
  let utente: string;

  const servizio = new VesteService({
    leggiKit: async idKit => {
      const idPdf = (await pdfDeiKit([idKit])).get(idKit)?.idOlimpoCloud ?? '';
      return { contenuto: { improntaPdf: improntaDelPdf(idPdf), proporzioni: [0.7], offerte: [] }, privato: { idPdf } } as never;
    },
  });
  const conPdf = async (altro: KitDiProva, idPdf: string) => {
    await sequelize.query('DELETE FROM files_runtime WHERE id_runtime = :id', { replacements: { id: altro.idRuntime } });
    await creaFile({ nome: 'volantino.pdf', tipoExportCodice: 'VOL', idRuntime: altro.idRuntime, idOlimpoCloud: idPdf, mime: 'application/pdf' });
  };
  const veste = async ({ idRuntime }: KitDiProva, idPdf: string) =>
    (await vestiDeiKit([{ idKit: idRuntime, improntaPdf: improntaDelPdf(idPdf) }])).get(idRuntime);

  beforeEach(async () => {
    await svuotaTabelle('grafiche_web', 'immagini_veste', 'vesti_web', 'sito_web_gdo', 'files_runtime', 'runtime_kit', 'promo', 'aree', 'canali', 'utenti', 'gdo');
    finti.elementiPagina.mockReset().mockResolvedValue(COPERTINA);
    finti.estrattoPagina.mockReset().mockResolvedValue(estratto('00000000000000aa'));
    finti.emitToClients.mockReset();
    kit = await creaKitRuntime();
    await conPdf(kit, 'pdf-1');
    finti.cliente = kit.idGdo;
    await SitoWebGdo.create({ id_gdo: kit.idGdo, data_avvio: '2027-01-11', stile: { ...STILE_PREDEFINITO, logo: null, firma: null } });
    utente = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat) VALUES (:utente, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { utente, email: `${utente}@esempio.it` } },
    );
  });

  it('con il sito non configurato legge solo il volantino aperto nella regia', async () => {
    await SitoWebGdo.destroy({ where: { id_gdo: kit.idGdo } });
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    await conPdf(altro, 'pdf-2');
    expect(await servizio.leggiProssimo()).toBe(false);

    await servizio.chiediLettura(kit.idGdo, { idKit: altro.idRuntime, improntaPdf: improntaDelPdf('pdf-2') });
    expect(await servizio.leggiProssimo()).toBe(true);
    expect(await veste(altro, 'pdf-2')).toMatchObject({ stato: 'da-confermare', letta: { improntaPdf: improntaDelPdf('pdf-2') } });
    expect(await servizio.leggiProssimo()).toBe(false);
    expect(await veste(kit, 'pdf-1')).toBeUndefined();
  });

  it('il motivo di un\'attesa resta scritto finche\' non si legge', async () => {
    finti.elementiPagina.mockRejectedValueOnce(new ErroreRispostaOlimpo('/veste/elementiPagina', 401));
    await servizio.leggiProssimo();
    expect(await veste(kit, 'pdf-1')).toEqual({ stato: 'da-leggere', motivo: 'Olimpo va aggiornato per poter leggere i volantini.', letta: null });
    await servizio.rileggi(kit.idGdo, kit.idRuntime, improntaDelPdf('pdf-1'));
    await servizio.leggiProssimo();
    expect(await veste(kit, 'pdf-1')).toMatchObject({ stato: 'da-confermare', motivo: null });
  });

  it('un titolo confermato rende certo il volantino che aspettava e si riconosce nel successivo', async () => {
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    expect(await servizio.leggiProssimo()).toBe(true);
    expect(await veste(kit, 'pdf-1')).toMatchObject({ stato: 'da-confermare', letta: { certa: false, lettura: { titolo: { dubbi: ['cifre'] } } } });
    expect(await servizio.leggiProssimo()).toBe(false);

    const grafica = await servizio.creaGrafica(
      kit.idGdo, { idKit: kit.idRuntime, improntaPdf: improntaDelPdf('pdf-1') }, { ruolo: 'titolo', scelta: { tipo: 'elementi', elementi: [1] }, testo: 'Tre per due' }, utente,
    );
    await sequelize.transaction(transaction => servizio.confermaGrafiche(kit.idGdo, [{ id: grafica.id, testo: null }], utente, transaction));
    await servizio.rivaluta(kit.idGdo);
    expect(await veste(kit, 'pdf-1')).toMatchObject({ stato: 'certa', letta: { certa: true, lettura: { titolo: { dubbi: [], grafica: grafica.id } } } });

    finti.estrattoPagina.mockClear();
    await conPdf(altro, 'pdf-2');
    expect(await servizio.leggiProssimo()).toBe(true);
    expect(await veste(altro, 'pdf-2')).toMatchObject({ stato: 'certa', letta: { lettura: { titolo: { grafica: grafica.id } } } });
    // Dalla memoria viene il testo: il disegno e' quello del suo PDF
    expect(finti.estrattoPagina).toHaveBeenCalledOnce();
    expect(finti.estrattoPagina.mock.lastCall?.[0]).toMatchObject({ idPdf: 'pdf-2' });
  });

  it('se il PDF cambia durante la lettura, si legge anche il nuovo', async () => {
    finti.elementiPagina.mockImplementationOnce(async (): Promise<ElementiPagina> => {
      await conPdf(kit, 'pdf-2');
      return COPERTINA;
    });
    await servizio.leggiProssimo();
    expect(await veste(kit, 'pdf-2')).toEqual({ stato: 'da-leggere', motivo: null, letta: null });
    expect((await veste(kit, 'pdf-1'))?.stato).toBe('da-confermare');
    await servizio.leggiProssimo();
    expect(finti.elementiPagina.mock.lastCall?.[0]).toMatchObject({ idPdf: 'pdf-2' });
    expect(await veste(kit, 'pdf-2')).toMatchObject({ stato: 'da-confermare', letta: { improntaPdf: improntaDelPdf('pdf-2') } });
  });

  it('chi chiede di rileggere durante la lettura ottiene una lettura nuova', async () => {
    const volantino = { idKit: kit.idRuntime, improntaPdf: improntaDelPdf('pdf-1') };
    finti.elementiPagina.mockImplementationOnce(async () => {
      await servizio.rileggi(kit.idGdo, volantino.idKit, volantino.improntaPdf);
      return COPERTINA;
    });
    await servizio.leggiProssimo();
    expect(await veste(kit, 'pdf-1')).toEqual({ stato: 'da-leggere', motivo: null, letta: null });
    expect(finti.emitToClients).not.toHaveBeenCalled();
    await servizio.leggiProssimo();
    expect(await veste(kit, 'pdf-1')).toMatchObject({ stato: 'da-confermare' });
  });
});
