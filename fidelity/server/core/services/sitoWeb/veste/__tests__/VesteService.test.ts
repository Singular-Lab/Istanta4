import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError, BusinessError, ExternalApiError, ServiceUnavailableError } from '../../../../../../lib/errors';
import type { GraficaDaCreare } from '../../../../../../lib/sitoWeb/regia/tipi';
import type { LetturaVeste } from '../../../../../../lib/sitoWeb/veste/tipi';
import { ErroreHttp } from '../../../../http/clienteHttp';
import { ErroreRispostaOlimpo } from '../../../../http/olimpo';

// Un volantino alla volta: che cosa resta scritto quando la lettura riesce, quando si rimanda e quando no.
const finti = vi.hoisted(() => ({
  cliente: 'gdo-1' as string | null, sitoConfigurato: vi.fn(), pdfDeiKit: vi.fn(), emitToClients: vi.fn(),
  elementiPagina: vi.fn(), estrattoPagina: vi.fn(),
  repository: {
    prendiProssimo: vi.fn(), rinnovaPresa: vi.fn(), lasciaPresa: vi.fn(), salvaLettura: vi.fn(), graficheDellaGdo: vi.fn(), pulisciVesti: vi.fn(),
    chiediLettura: vi.fn(), salvaGraficaScelta: vi.fn(), vesteLetta: vi.fn(), vestiDaConfermare: vi.fn(), rendiCerta: vi.fn(), rimettiDaLeggere: vi.fn(), segnaConfermate: vi.fn(),
  },
}));

vi.mock('../../interruttore', () => ({ sitoConfigurato: finti.sitoConfigurato }));
vi.mock('../../../configPerGdo', () => ({ idGdoCliente: async () => finti.cliente }));
vi.mock('../../../../repositories/InsightVolantinoRepository', async importOriginal => ({ ...(await importOriginal<object>()), pdfDeiKit: finti.pdfDeiKit }));
vi.mock('../../../../repositories/VesteWebRepository', async importOriginal => ({ ...(await importOriginal<object>()), ...finti.repository }));
vi.mock('../../../../http/olimpoVeste', async importOriginal => ({
  ...(await importOriginal<object>()), elementiPagina: finti.elementiPagina, estrattoPagina: finti.estrattoPagina,
}));
vi.mock('../../../../../ws-server', () => ({ emitToClients: finti.emitToClients }));
vi.mock('../../../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { OlimpoOccupato, PaginaTroppoPiena } from '../../../../http/olimpoVeste';
import { log } from '../../../../logger';
import { azzeraOsservatoriCambioDati, registraOsservatoreCambioDati } from '../../../../realtime/osservatoriCambioDati';
import { improntaDelPdf } from '../../offerteWeb';
import { VesteService } from '../VesteService';
import { elemento, estratto, fondo, grafica, IMMAGINE, pagina, SEGNO_TITOLO, titolo } from './dati';

const ADESSO = new Date('2027-01-10T10:00:00Z');
const PRESA = { idKit: 'kit-1', improntaPdf: improntaDelPdf('pdf-1'), tentativi: 0, motivo: null as string | null, presaIl: ADESSO };
const VOLANTINO = { idKit: PRESA.idKit, improntaPdf: PRESA.improntaPdf };
const COPERTINA = pagina(fondo(0), titolo(1));

const { repository } = finti;
const leggiKit = vi.fn();
const servizio = new VesteService({ leggiKit });

const esito = () => repository.lasciaPresa.mock.calls[0][1];
const fra = (minuti: number) => new Date(ADESSO.getTime() + minuti * 60_000);
const conErrore = (errore: Error, tentativi = 0, motivo: string | null = null) => {
  repository.prendiProssimo.mockResolvedValue({ ...PRESA, tentativi, motivo });
  finti.elementiPagina.mockRejectedValue(errore);
  return servizio.leggiProssimo();
};
const occupato = new OlimpoOccupato(20_000);
const senzaRisposta = new ErroreHttp('rete', 'http://olimpo.test/olimpo', false);
const spento = new ErroreHttp('rete', 'http://olimpo.test/olimpo', true);

beforeEach(() => {
  vi.useFakeTimers({ now: ADESSO, toFake: ['Date'] });
  for (const finto of [...Object.values(repository), leggiKit, finti.pdfDeiKit, finti.emitToClients]) finto.mockReset();
  finti.cliente = 'gdo-1';
  finti.sitoConfigurato.mockReset().mockResolvedValue(true);
  finti.elementiPagina.mockReset().mockResolvedValue(COPERTINA);
  finti.estrattoPagina.mockReset().mockResolvedValue(estratto('00000000000000ff'));
  finti.pdfDeiKit.mockResolvedValue(new Map([['kit-1', { idOlimpoCloud: 'pdf-1' }]]));
  repository.prendiProssimo.mockResolvedValue(PRESA);
  repository.rinnovaPresa.mockImplementation(async (presa: typeof PRESA) => ({ ...presa, presaIl: new Date(presa.presaIl.getTime() + 1000) }));
  repository.salvaLettura.mockResolvedValue(true);
  repository.graficheDellaGdo.mockResolvedValue([]);
  repository.vestiDaConfermare.mockResolvedValue([]);
  leggiKit.mockResolvedValue({ contenuto: { improntaPdf: PRESA.improntaPdf, proporzioni: [0.7], offerte: [] }, privato: { idPdf: 'pdf-1' } });
});

afterEach(() => {
  vi.useRealTimers();
  azzeraOsservatoriCambioDati();
});

describe('un passo del lavoro', () => {
  it('senza un cliente non guarda nemmeno i kit', async () => {
    finti.cliente = null;
    expect(await servizio.leggiProssimo()).toBe(false);
    await servizio.pulisci();
    await servizio.chiediLettura('gdo-1', VOLANTINO);
    for (const nome of ['prendiProssimo', 'pulisciVesti', 'chiediLettura'] as const) expect(repository[nome]).not.toHaveBeenCalled();
  });

  it('con il sito spento legge solo i volantini richiesti, e non fa pulizia', async () => {
    finti.sitoConfigurato.mockResolvedValue(false);
    await servizio.chiediLettura('altra-gdo', VOLANTINO);
    expect(repository.chiediLettura).not.toHaveBeenCalled();
    await servizio.chiediLettura('gdo-1', VOLANTINO);
    expect(repository.chiediLettura).toHaveBeenCalledExactlyOnceWith('gdo-1', VOLANTINO);

    expect(await servizio.leggiProssimo()).toBe(true);
    expect(repository.prendiProssimo).toHaveBeenCalledExactlyOnceWith('gdo-1', '2027-01-10', true);
    expect(repository.salvaLettura).toHaveBeenCalledOnce();
    await servizio.pulisci();
    expect(repository.pulisciVesti).not.toHaveBeenCalled();
  });

  it('con il sito acceso aprire la regia non cambia la coda', async () => {
    await servizio.chiediLettura('gdo-1', VOLANTINO);
    expect(repository.chiediLettura).not.toHaveBeenCalled();
  });

  it('senza volantini da leggere finisce subito', async () => {
    repository.prendiProssimo.mockResolvedValue(null);
    expect(await servizio.leggiProssimo()).toBe(false);
    expect(repository.prendiProssimo).toHaveBeenCalledExactlyOnceWith('gdo-1', '2027-01-10', false);
    expect(leggiKit).not.toHaveBeenCalled();
  });

  it('salva la lettura con l\'ultima presa e avvisa le pagine della regia, senza nessun webhook', async () => {
    const osservatore = vi.fn();
    registraOsservatoreCambioDati(osservatore);
    expect(await servizio.leggiProssimo()).toBe(true);

    const [idGdo, presa, daSalvare] = repository.salvaLettura.mock.calls[0];
    expect(idGdo).toBe('gdo-1');
    // Una chiamata per la copertina e una per il titolo: due rinnovi
    expect(presa.presaIl).toEqual(new Date(ADESSO.getTime() + 2000));
    expect(daSalvare.lettura.titolo.dubbi).toEqual([]);
    expect(repository.lasciaPresa).not.toHaveBeenCalled();
    expect(finti.emitToClients).toHaveBeenCalledExactlyOnceWith(
      'dati:cambiato', { risorsa: 'regia-web', azione: 'modificato', id: 'kit-1', origine: null }, 'gdo:gdo-1',
    );
    expect(osservatore).not.toHaveBeenCalled();
  });

  it('i box del volantino arrivano al lettore: un titolo sopra un prodotto ha un dubbio', async () => {
    leggiKit.mockResolvedValue({
      contenuto: {
        improntaPdf: PRESA.improntaPdf, proporzioni: [0.7],
        offerte: [{ posizioni: [{ pagina: 1, riquadro: { x: 0.3, y: 0.4, w: 0.4, h: 0.3 } }, { pagina: 1, riquadro: null }] }],
      },
      privato: { idPdf: 'pdf-1' },
    });
    await servizio.leggiProssimo();
    expect(repository.salvaLettura.mock.calls[0][2].lettura.titolo.dubbi).toEqual(['box']);
  });

  it('se intanto il volantino e\' tornato da leggere non salva e non avvisa', async () => {
    repository.salvaLettura.mockResolvedValue(false);
    expect(await servizio.leggiProssimo()).toBe(true);
    expect(finti.emitToClients).not.toHaveBeenCalled();
  });

  it('se la presa si perde a meta\' smette di chiedere a Olimpo', async () => {
    repository.rinnovaPresa.mockResolvedValueOnce({ ...PRESA }).mockResolvedValue(null);
    await servizio.leggiProssimo();
    expect(finti.elementiPagina).toHaveBeenCalledOnce();
    expect(finti.estrattoPagina).not.toHaveBeenCalled();
    expect(repository.salvaLettura).not.toHaveBeenCalled();
    expect(esito()).toMatchObject({ stato: 'da-leggere', tentativi: 0 });
  });

  it('un titolo confermato durante la lettura vale subito', async () => {
    const letta = { lettura: { titolo: null }, copertina: COPERTINA, lettaIl: ADESSO };
    repository.graficheDellaGdo.mockResolvedValueOnce([]).mockResolvedValue([grafica()]);
    repository.vestiDaConfermare.mockResolvedValue([{ ...VOLANTINO, segni: [SEGNO_TITOLO] }]);
    repository.vesteLetta.mockResolvedValue(letta);
    await servizio.leggiProssimo();
    expect(repository.vestiDaConfermare).toHaveBeenCalledExactlyOnceWith('gdo-1', '2027-01-10', PRESA);
    expect(repository.rendiCerta).toHaveBeenCalledOnce();
  });
});

describe('quando la lettura non riesce', () => {
  it('occupato: si ripassa quando dice Olimpo, senza contare un tentativo', async () => {
    expect(await conErrore(occupato, 2)).toBe(true);
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 2, riprovaDal: new Date(ADESSO.getTime() + 20_000), motivo: null });
    expect(finti.emitToClients).not.toHaveBeenCalled();
  });

  it.each<[string, Error]>([
    ['connessione rifiutata', spento],
    ['502 di un proxy', new ErroreRispostaOlimpo('/veste/elementiPagina', 502)],
  ])('Olimpo spento (%s): si ripassa ogni cinque minuti, e nessun volantino resta non letto', async (_caso, errore) => {
    for (let volta = 0; volta < 3; volta += 1) {
      // Come nella coda: si riparte con i tentativi scritti la volta prima
      const { tentativi, motivo } = repository.lasciaPresa.mock.lastCall?.[1] ?? {};
      await conErrore(errore, tentativi, motivo);
      expect(repository.lasciaPresa.mock.lastCall?.[1]).toEqual({ stato: 'da-leggere', tentativi: 0, riprovaDal: fra(5), motivo: 'Olimpo non risponde.' });
    }
    // Lo stesso motivo si dice una volta sola
    expect(finti.emitToClients).toHaveBeenCalledOnce();
  });

  it('Olimpo spento a meta\' dell\'ultimo tentativo: la lettura si rifa\' intera, non si salva senza una pagina', async () => {
    repository.prendiProssimo.mockResolvedValue({ ...PRESA, tentativi: 2 });
    leggiKit.mockResolvedValue({ contenuto: { improntaPdf: PRESA.improntaPdf, proporzioni: [0.7, 0.7], offerte: [] }, privato: { idPdf: 'pdf-1' } });
    finti.elementiPagina.mockResolvedValueOnce(COPERTINA).mockRejectedValue(spento);
    await servizio.leggiProssimo();
    expect(repository.salvaLettura).not.toHaveBeenCalled();
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 2, riprovaDal: fra(5), motivo: 'Olimpo non risponde.' });
  });

  it.each([401, 403])('Olimpo da aggiornare (%i): si ripassa ogni ora, con un avviso solo per tutti i volantini', async status => {
    // Oltre l'ora dell'avviso di un'altra prova
    vi.setSystemTime(new Date(ADESSO.getTime() + status * 60 * 60_000));
    const adesso = Date.now();
    const daAggiornare = new ErroreRispostaOlimpo('/veste/elementiPagina', status);
    vi.mocked(log.warn).mockClear();
    vi.mocked(log.info).mockClear();
    for (let volantino = 0; volantino < 3; volantino += 1) await conErrore(daAggiornare, 2);
    expect(repository.lasciaPresa).toHaveBeenCalledTimes(3);
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 2, riprovaDal: new Date(adesso + 60 * 60_000), motivo: 'Olimpo va aggiornato per poter leggere i volantini.' });
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Olimpo va aggiornato'), expect.anything());
    expect(log.info).not.toHaveBeenCalled();

    vi.setSystemTime(new Date(adesso + 60 * 60_000));
    await conErrore(daAggiornare, 2);
    expect(log.warn).toHaveBeenCalledTimes(2);
  });

  it.each<[string, Error]>([
    ['illeggibile', new ErroreRispostaOlimpo('/veste/elementiPagina', 422)],
    ['con troppi elementi', new PaginaTroppoPiena(20_000)],
  ])('copertina %s: non letta subito, con il motivo, e la regia lo sa', async (_caso, errore) => {
    await conErrore(errore);
    expect(esito()).toEqual({ stato: 'non-letta', tentativi: 1, riprovaDal: null, motivo: 'La prima pagina del PDF non si riesce a leggere.' });
    expect(finti.emitToClients).toHaveBeenCalledOnce();
  });

  it.each<[string, Error, string]>([
    ['PDF non trovato', new ErroreRispostaOlimpo('/veste/elementiPagina', 404), 'Il PDF del volantino non si trova in Olimpo.'],
    ['connessione caduta a meta\'', senzaRisposta, 'Olimpo non ha risposto.'],
    ['tempo scaduto', new ErroreHttp('timeout', 'http://olimpo.test/olimpo', false), 'Olimpo non ha risposto.'],
    ['errore di Olimpo', new ErroreRispostaOlimpo('/veste/elementiPagina', 500), 'La lettura del PDF non è riuscita.'],
  ])('%s: due volte si riprova, sempre piu\' tardi, alla terza resta non letta', async (_caso, errore, motivo) => {
    await conErrore(errore);
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 1, riprovaDal: fra(5), motivo });
    repository.lasciaPresa.mockClear();
    await conErrore(errore, 1);
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 2, riprovaDal: fra(60), motivo });
    repository.lasciaPresa.mockClear();
    await conErrore(errore, 2);
    expect(esito()).toEqual({ stato: 'non-letta', tentativi: 3, riprovaDal: null, motivo });
  });

  it('un volantino che ha gia\' fatto cadere il processo tre volte non si apre piu\'', async () => {
    repository.prendiProssimo.mockResolvedValue({ ...PRESA, tentativi: 3 });
    await servizio.leggiProssimo();
    expect(finti.elementiPagina).not.toHaveBeenCalled();
    expect(esito()).toMatchObject({ stato: 'non-letta' });
  });

  it('un kit che non puo\' ancora andare sul sito aspetta, senza contare un tentativo', async () => {
    leggiKit.mockRejectedValue(new BusinessError({ message: 'Nessuna offerta', rule: 'sito' }));
    await servizio.leggiProssimo();
    expect(finti.elementiPagina).not.toHaveBeenCalled();
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 0, riprovaDal: fra(30), motivo: null });
  });

  it('se il kit ha gia\' un altro PDF questo non si legge', async () => {
    leggiKit.mockResolvedValue({ contenuto: { improntaPdf: improntaDelPdf('pdf-2'), proporzioni: [0.7], offerte: [] }, privato: { idPdf: 'pdf-2' } });
    await servizio.leggiProssimo();
    expect(finti.elementiPagina).not.toHaveBeenCalled();
    expect(esito()).toMatchObject({ stato: 'da-leggere', tentativi: 0 });
  });

  it('alla chiusura del processo torna da leggere subito, senza contare un tentativo', async () => {
    const chiusura = new AbortController();
    finti.elementiPagina.mockImplementation(async (_pagina: unknown, segnale: AbortSignal) => {
      expect(segnale).toBe(chiusura.signal);
      chiusura.abort();
      throw senzaRisposta;
    });
    await servizio.leggiProssimo(chiusura.signal);
    expect(esito()).toEqual({ stato: 'da-leggere', tentativi: 0, riprovaDal: null, motivo: null });
    expect(finti.emitToClients).not.toHaveBeenCalled();
  });
});

describe('grafica scelta a mano', () => {
  const scegli = (corpo: Partial<GraficaDaCreare> = {}) => servizio.creaGrafica(
    'gdo-1', VOLANTINO, { ruolo: 'titolo', scelta: { tipo: 'elementi', elementi: [1] }, testo: ' Festa del gusto ', ...corpo } as GraficaDaCreare, 'utente-1',
  );

  beforeEach(() => repository.vesteLetta.mockResolvedValue({ lettura: {}, copertina: COPERTINA, lettaIl: ADESSO }));

  it('un titolo si salva con la sua immagine, ancora da confermare', async () => {
    const creata = await scegli();
    expect(creata).toEqual({
      id: expect.any(String), ruolo: 'titolo', segni: [SEGNO_TITOLO], testo: 'Festa del gusto', confermata: false,
      immagine: { impronta: '00000000000000ff', larghezza: 1200, altezza: 400 },
    });
    expect(finti.estrattoPagina).toHaveBeenCalledExactlyOnceWith({ idPdf: 'pdf-1', pagina: 1, proporzione: 0.7 }, [1], 1200);
    expect(repository.salvaGraficaScelta).toHaveBeenCalledExactlyOnceWith(
      'gdo-1', { id: creata.id, ruolo: 'titolo', segni: [SEGNO_TITOLO], testo: 'Festa del gusto', improntaImmagine: '00000000000000ff', confermataDa: null },
      expect.objectContaining({ contenuto: expect.any(Buffer) }), '2027-01-10',
    );
  });

  it('un riquadro di servizio e\' subito confermato da chi lo sceglie', async () => {
    const creata = await scegli({ ruolo: 'servizio', scelta: { tipo: 'riquadro', riquadro: { x: 0.28, y: 0.28, w: 0.44, h: 0.16 } }, testo: '' });
    expect(creata).toMatchObject({ ruolo: 'servizio', confermata: true, testo: null });
    expect(repository.salvaGraficaScelta.mock.calls[0][1]).toMatchObject({ confermataDa: 'utente-1' });
  });

  it('una scelta senza disegni non va bene', async () => {
    await expect(scegli({ scelta: { tipo: 'elementi', elementi: [77] } })).rejects.toBeInstanceOf(BadRequestError);
    await expect(scegli({ scelta: { tipo: 'riquadro', riquadro: { x: 0, y: 0, w: 0.1, h: 0.1 } } })).rejects.toBeInstanceOf(BadRequestError);
    expect(finti.estrattoPagina).not.toHaveBeenCalled();
  });

  it('un riquadro di servizio senza sagome non si riconoscerebbe altrove', async () => {
    repository.vesteLetta.mockResolvedValue({ lettura: {}, copertina: pagina(elemento(0)), lettaIl: ADESSO });
    await expect(scegli({ ruolo: 'servizio', scelta: { tipo: 'elementi', elementi: [0] } })).rejects.toBeInstanceOf(BadRequestError);
  });

  it('prima della lettura, o con un PDF gia\' sostituito, si dice di riprovare', async () => {
    repository.vesteLetta.mockResolvedValue(null);
    await expect(scegli()).rejects.toBeInstanceOf(BusinessError);
    repository.vesteLetta.mockResolvedValue({ lettura: {}, copertina: COPERTINA, lettaIl: ADESSO });
    finti.pdfDeiKit.mockResolvedValue(new Map([['kit-1', { idOlimpoCloud: 'pdf-2' }]]));
    await expect(scegli()).rejects.toBeInstanceOf(BusinessError);
  });

  it.each<[string, Error, new (...argomenti: never[]) => Error, string]>([
    ['occupato', occupato, ServiceUnavailableError, 'Olimpo sta leggendo altri volantini: riprova fra poco.'],
    ['spento', spento, ServiceUnavailableError, 'Olimpo non risponde: riprova fra qualche minuto.'],
    ['spento dietro un proxy', new ErroreRispostaOlimpo('/veste/estrattoPagina', 502), ServiceUnavailableError, 'Olimpo non risponde: riprova fra qualche minuto.'],
    ['da aggiornare', new ErroreRispostaOlimpo('/veste/estrattoPagina', 401), ServiceUnavailableError, 'Olimpo va aggiornato per poter scegliere una grafica.'],
    ['caduto a meta\'', senzaRisposta, ExternalApiError, 'scegli una parte più piccola'],
    ['disegno che non si estrae', new ErroreRispostaOlimpo('/veste/estrattoPagina', 422), ExternalApiError, 'scegli una parte più piccola'],
  ])('Olimpo %s: chi sta aspettando sa che cosa fare', async (_caso, errore, tipo, testo) => {
    finti.estrattoPagina.mockRejectedValue(errore);
    const esitoScelta = scegli();
    await expect(esitoScelta).rejects.toBeInstanceOf(tipo);
    await expect(esitoScelta).rejects.toThrow(testo);
    expect(repository.salvaGraficaScelta).not.toHaveBeenCalled();
  });
});

describe('dopo una conferma', () => {
  const LETTURA = { titolo: null, fondo: { tinta: '#ffee00', sfumatura: null, scena: null }, capitoli: [] } as LetturaVeste;

  it('i volantini con quel titolo diventano certi, senza chiedere niente a Olimpo', async () => {
    repository.graficheDellaGdo.mockResolvedValue([grafica()]);
    const altro = { idKit: 'kit-2', improntaPdf: 'altra', segni: ['300.cccccccccccc'] };
    repository.vestiDaConfermare.mockResolvedValue([{ ...VOLANTINO, segni: [SEGNO_TITOLO] }, altro]);
    repository.vesteLetta.mockResolvedValue({ lettura: LETTURA, copertina: COPERTINA, lettaIl: ADESSO });

    await servizio.rivaluta('gdo-1');
    expect(repository.vesteLetta).toHaveBeenCalledOnce();
    expect(repository.rendiCerta).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(VOLANTINO), ADESSO,
      { ...LETTURA, titolo: expect.objectContaining({ grafica: 'grafica-1', dubbi: [], immagine: IMMAGINE, elementi: [1] }) },
    );
    expect(finti.elementiPagina).not.toHaveBeenCalled();
    expect(finti.estrattoPagina).not.toHaveBeenCalled();
  });

  it('un titolo che il volantino ha gia\' letto tiene l\'immagine del suo PDF', async () => {
    const letto = { riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, elementi: [1], segni: [SEGNO_TITOLO], immagine: { impronta: '00000000000000bb', larghezza: 1200, altezza: 400 }, grafica: null };
    repository.graficheDellaGdo.mockResolvedValue([grafica()]);
    repository.vestiDaConfermare.mockResolvedValue([{ ...VOLANTINO, segni: [SEGNO_TITOLO] }]);
    repository.vesteLetta.mockResolvedValue({ lettura: { ...LETTURA, titolo: { ...letto, dubbi: ['cifre'] } }, copertina: COPERTINA, lettaIl: ADESSO });

    await servizio.rivaluta('gdo-1');
    expect(repository.rendiCerta).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(VOLANTINO), ADESSO, { ...LETTURA, titolo: { ...letto, dubbi: [], grafica: 'grafica-1' } },
    );
  });

  it('senza titoli confermati non guarda i volantini', async () => {
    repository.graficheDellaGdo.mockResolvedValue([grafica({ confermata: false }), grafica({ ruolo: 'servizio' })]);
    await servizio.rivaluta('gdo-1');
    expect(repository.vestiDaConfermare).not.toHaveBeenCalled();
  });
});
