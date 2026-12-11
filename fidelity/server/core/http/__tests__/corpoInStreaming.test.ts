import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eCorpoInStreaming, multipartDaFile } from '../corpoInStreaming';

let cartella: string;
let percorso: string;
const contenuto = Buffer.from(`%PDF-1.7\n${'x'.repeat(200_000)}\n%%EOF`);

beforeEach(async () => {
  cartella = await mkdtemp(path.join(tmpdir(), 'corpo-in-streaming-'));
  percorso = path.join(cartella, 'volantino.pdf');
  await writeFile(percorso, contenuto);
});

afterEach(async () => {
  await rm(cartella, { recursive: true, force: true });
});

async function leggiTutto(flusso: ReadableStream<Uint8Array>): Promise<Buffer> {
  const pezzi: Buffer[] = [];
  const lettore = flusso.getReader();
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    pezzi.push(Buffer.from(value));
  }
  return Buffer.concat(pezzi);
}

describe('multipart letto dal disco', () => {
  it('è un multipart/form-data valido con i campi e il file, della lunghezza dichiarata', async () => {
    const corpo = await multipartDaFile(
      { json_meta_materiale: JSON.stringify({ FileName: 'Volantino è.pdf' }) },
      { campo: 'file', percorso, nomeFile: 'Volantino è.pdf', tipoContenuto: 'application/pdf' },
    );
    expect(eCorpoInStreaming(corpo)).toBe(true);
    const byte = await leggiTutto(corpo.crea());
    expect(byte.length).toBe(corpo.lunghezza);

    const dati = await new Response(byte, { headers: { 'content-type': corpo.tipoContenuto } }).formData();
    expect(JSON.parse(String(dati.get('json_meta_materiale')))).toEqual({ FileName: 'Volantino è.pdf' });
    const file = dati.get('file') as File;
    expect(Buffer.from(await file.arrayBuffer()).equals(contenuto)).toBe(true);
    expect(file.type).toBe('application/pdf');
  });

  it('conta i byte del file mentre passano e ogni flusso riparte da capo', async () => {
    const avanzamento: number[] = [];
    const corpo = await multipartDaFile({}, { campo: 'file', percorso, nomeFile: 'v.pdf', tipoContenuto: 'application/pdf' }, inviati => avanzamento.push(inviati));
    const primo = await leggiTutto(corpo.crea());
    expect(avanzamento.at(-1)).toBe(contenuto.length);
    expect([...avanzamento].sort((a, b) => a - b)).toEqual(avanzamento);
    const secondo = await leggiTutto(corpo.crea());
    expect(secondo.equals(primo)).toBe(true);
  });

  it('un nome con virgolette o a capo non rompe le intestazioni', async () => {
    const corpo = await multipartDaFile({}, { campo: 'file', percorso, nomeFile: 'a"b\r\nc.pdf', tipoContenuto: 'application/pdf' });
    const testo = (await leggiTutto(corpo.crea())).toString('latin1');
    const intestazione = testo.split('\r\n').find(riga => riga.startsWith('Content-Disposition: form-data; name="file"'));
    expect(intestazione).toContain('filename="a_b__c.pdf"');
    expect(intestazione).toContain("filename*=UTF-8''a%22b%0D%0Ac.pdf");
  });
});
