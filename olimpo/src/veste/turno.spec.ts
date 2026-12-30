import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { POSTI, Turno, TurnoPieno } from './turno';

describe('veste: una lettura alla volta', () => {
  let radice: string;
  const cartella = () => path.join(radice, 'olimpo-veste');

  beforeEach(() => {
    radice = fs.mkdtempSync(path.join(os.tmpdir(), 'turno-'));
    jest.spyOn(os, 'tmpdir').mockReturnValue(radice);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(radice, { recursive: true, force: true });
  });

  /** Un lavoro che resta in corso finché il test non lo conclude. */
  const sospeso = () => {
    let concludi!: () => void;
    const attesa = new Promise<void>((risolvi) => (concludi = risolvi));
    return { concludi, lavoro: jest.fn(() => attesa) };
  };
  const finche = async (condizione: () => boolean) => {
    while (!condizione()) await new Promise((riprendi) => setTimeout(riprendi, 5));
  };

  it('dà al lavoro una cartella vuota, senza i resti di una lettura interrotta, e la toglie', async () => {
    fs.mkdirSync(cartella());
    fs.writeFileSync(path.join(cartella(), 'pagina.svg'), 'rimasto');
    const esito = await new Turno().esegui(async (sua) => {
      expect(fs.readdirSync(sua)).toEqual([]);
      fs.writeFileSync(path.join(sua, 'pagina.svg'), 'x');
      return 'letta';
    });
    expect(esito).toBe('letta');
    expect(fs.readdirSync(radice)).toEqual([]);
  });

  it('toglie cartella e lock anche se il lavoro fallisce, e quello dopo parte', async () => {
    const turno = new Turno();
    await expect(turno.esegui(() => Promise.reject(new Error('rotto')))).rejects.toThrow('rotto');
    expect(fs.readdirSync(radice)).toEqual([]);
    await expect(turno.esegui(async () => 1)).resolves.toBe(1);
  });

  it('esegue i lavori uno dopo l\'altro e, finiti i posti, rifiuta subito', async () => {
    const turno = new Turno();
    const lavori = Array.from({ length: POSTI }, sospeso);
    const esiti = lavori.map(({ lavoro }) => turno.esegui(lavoro));
    await finche(() => lavori[0].lavoro.mock.calls.length === 1);
    const pieno = await turno.esegui(async () => 1).catch((errore) => errore);
    expect(pieno).toBeInstanceOf(TurnoPieno);
    expect(pieno.riprovaFraSecondi).toBeGreaterThan(0);
    expect(lavori[1].lavoro).not.toHaveBeenCalled();

    lavori[0].concludi();
    await finche(() => lavori[1].lavoro.mock.calls.length === 1);
    expect(lavori[2].lavoro).not.toHaveBeenCalled();
    lavori.forEach(({ concludi }) => concludi());
    await Promise.all(esiti);
    // I posti si sono liberati
    await expect(turno.esegui(async () => 1)).resolves.toBe(1);
  });

  it('aspetta la lettura di un altro processo, ma non per sempre', async () => {
    const altroProcesso = new Turno();
    const { lavoro, concludi } = sospeso();
    const lettura = altroProcesso.esegui(lavoro);
    await finche(() => lavoro.mock.calls.length === 1);

    const mai = jest.fn(async () => 1);
    await expect(new Turno(150).esegui(mai)).rejects.toBeInstanceOf(TurnoPieno);
    expect(mai).not.toHaveBeenCalled();
    // La cartella dell'altro processo non si tocca
    expect(fs.existsSync(cartella())).toBe(true);

    const dopo = new Turno().esegui(async () => 2);
    concludi();
    await expect(dopo).resolves.toBe(2);
    await lettura;
  });
});
