import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileManagementService } from '../FileManagementService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

// TASK-2a519749: l'invio cerca prima un kit maschera con quel guid; di default non ce n'e'
vi.mock('../kitMaschera', () => ({
  kitMascheraPerId: vi.fn().mockResolvedValue(null),
  vociAnagrafica: vi.fn().mockResolvedValue({ canali: new Map(), aree: new Map() }),
}));

describe('FileManagementService.invioMaterialeAdFP: tipo di file non supportato', () => {
  let tmpRoot: string;
  let temporaneo: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fidelity-invio-'));
    fs.mkdirSync(path.join(tmpRoot, 'temporanei'));
    temporaneo = path.join(tmpRoot, 'temporanei', '3f2a9c1e.txt');
    fs.writeFileSync(temporaneo, 'testo');
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const invia = () => {
    const tipoExportService = { getTipoExportById: vi.fn().mockResolvedValue({ codice: 'STAMPA' }) };
    const service = new FileManagementService(
      {} as any, tipoExportService as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );
    return service.invioMaterialeAdFP(
      'kit-1', 'tipo-1', 'materiale.txt', '{}',
      { path: temporaneo, originalname: 'materiale.txt', mimetype: 'text/plain' } as Express.Multer.File,
      { headers: {} } as any
    );
  };

  it('il chiamante riceve l\'errore del tipo (400) e il temporaneo viene rimosso', async () => {
    await expect(invia()).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining("'.txt' non supportato") });
    expect(fs.existsSync(temporaneo)).toBe(false);
  });

  it('un temporaneo gia\' assente non copre l\'errore del tipo con ENOENT', async () => {
    fs.rmSync(temporaneo);

    await expect(invia()).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('non supportato') });
  });

  it('senza file risponde 400 invece di un errore interno', async () => {
    const tipoExportService = { getTipoExportById: vi.fn() };
    const service = new FileManagementService(
      {} as any, tipoExportService as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );

    await expect(
      service.invioMaterialeAdFP('kit-1', 'tipo-1', 'materiale.pdf', '{}', undefined as any, { headers: {} } as any)
    ).rejects.toMatchObject({ httpStatus: 400, message: 'File del materiale mancante' });
    expect(tipoExportService.getTipoExportById).not.toHaveBeenCalled();
  });
});

describe('FileManagementService.invioMaterialeAdFP: kit maschera (TASK-2a519749)', () => {
  let tmpRoot: string;
  let temporaneo: string;

  const KIT = {
    id: 'km-1',
    canaliScelti: ['c1'],
    areeScelte: ['a1', 'a2', 'a3'],
    idPilota: 'r2',
    tipiDiExportInKit: null,
    figli: [
      { guidCanale: 'c1', guidArea: 'a1', guidIdRuntime: 'r1', stato: 'IN_LAVORAZIONE' },
      { guidCanale: 'c1', guidArea: 'a2', guidIdRuntime: 'r2', stato: 'IN_LAVORAZIONE' },
      { guidCanale: 'c1', guidArea: 'a3', guidIdRuntime: 'r3', stato: 'ELIMINATO' },
    ],
  };

  beforeEach(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fidelity-maschera-'));
    temporaneo = path.join(tmpRoot, 'materiale.pdf');
    fs.writeFileSync(temporaneo, '%PDF-1.4');
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockReset().mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const prepara = () => {
    const tipoExportService = { getTipoExportById: vi.fn().mockResolvedValue({ codice: 'STAMPA', nome: 'Stampa' }) };
    const dipendenze = [{}, tipoExportService, {}, {}, {}, {}, {}];
    const service = new FileManagementService(
      ...(dipendenze as unknown as ConstructorParameters<typeof FileManagementService>)
    );
    // Il ramo di sempre e' sostituito: qui si verifica solo a chi arriva il materiale
    const smista = vi.spyOn(service as unknown as { smistaMateriale: (...args: unknown[]) => Promise<unknown> }, 'smistaMateriale')
      .mockImplementation(async (...args: unknown[]) => ({ esito: true, destinatario: args[4] }));
    const invia = (guid: string, opzioni?: Record<string, unknown>) => service.invioMaterialeAdFP(
      guid, 'tipo-1', 'materiale.pdf', '{}',
      { path: temporaneo, originalname: 'materiale.pdf', mimetype: 'application/pdf' } as Express.Multer.File,
      { headers: {} } as unknown as Parameters<FileManagementService['invioMaterialeAdFP']>[5],
      opzioni
    );
    return { invia, smista };
  };

  it('un runtime normale segue il percorso di sempre, con il suo guid e il file originale', async () => {
    const { invia, smista } = prepara();

    const esito = await invia('runtime-normale');

    expect(smista).toHaveBeenCalledTimes(1);
    expect(smista.mock.calls[0][4]).toBe('runtime-normale');
    expect((smista.mock.calls[0][0] as Express.Multer.File).path).toBe(temporaneo);
    expect(esito).toEqual({ esito: true, destinatario: 'runtime-normale' });
  });

  it('propagazione "pilota": il materiale va solo al pilota, mai al kit maschera', async () => {
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValue(KIT as never);
    const { invia, smista } = prepara();

    const esito = await invia('km-1', { propagazione: 'pilota' });

    expect(smista.mock.calls.map(c => c[4])).toEqual(['r2']);
    expect(esito).toEqual({ esito: true, destinatario: 'r2' });
    expect(fs.existsSync(temporaneo)).toBe(false);
  });

  it('propagazione assente vale "tutti": pilota per primo, esclusi gli eliminati, ognuno con la sua copia', async () => {
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValue(KIT as never);
    const { invia, smista } = prepara();

    const esito = await invia('km-1');

    expect(smista.mock.calls.map(c => c[4])).toEqual(['r2', 'r1']);
    const percorsi = smista.mock.calls.map(c => (c[0] as Express.Multer.File).path);
    expect(new Set(percorsi).size).toBe(2);
    expect(percorsi).not.toContain(temporaneo);
    expect(esito).toEqual({ esito: true, destinatario: 'r2' });
    // Copie e temporaneo rimossi
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
  });

  it('un pilota atteso diverso da quello di FP risponde 409 e non smista nulla', async () => {
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValue(KIT as never);
    const { invia, smista } = prepara();

    await expect(invia('km-1', { propagazione: 'tutti', guidPilotaAtteso: 'r1' }))
      .rejects.toMatchObject({ httpStatus: 409, message: 'pilota cambiato in Fidelity: riapri la lavorazione' });
    expect(smista).not.toHaveBeenCalled();
  });

  it('il pilota atteso uguale a quello di FP lascia passare il materiale', async () => {
    const { kitMascheraPerId } = await import('../kitMaschera');
    vi.mocked(kitMascheraPerId).mockResolvedValue(KIT as never);
    const { invia, smista } = prepara();

    await invia('km-1', { propagazione: 'pilota', guidPilotaAtteso: 'r2' });

    expect(smista.mock.calls.map(c => c[4])).toEqual(['r2']);
  });
});
