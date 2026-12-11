import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { STATO_PROMO } from '../../../../lib/enums';
import type { TracciatiAttributes } from '../../../../lib/types';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaGdo } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import type { TracciatiResponseDTO } from '../../dto';
import { TracciatiRepository } from '../../repositories/TracciatiRepository';
import { statoIstantaTracciati } from '../AllineamentoIstanta';
import { nomiAutori } from '../autoriTracciati';
import { TracciatoService } from '../TracciatoService';

// Elenchi dei tracciati su PostgreSQL vero (GET /api/tracciati/promo/:idPromo, chiamato anche da
// DB1): senza includeBlob ne includeJson il file (bytea) resta nel database e la dimensione la
// calcola octet_length. La risposta e' quella di prima, byte per byte.

async function creaPromo(idGdo: string): Promise<string> {
  const id = randomUUID();
  await sequelize.query(
    `INSERT INTO "promo" ("id_promo", "nome_promo", "data_registrazione", "validita_dal", "validita_al", "offset_visibilita", "stato", "context", "gdo", "createdat", "updatedat")
     VALUES (:id, :nome, now(), now(), now(), 0, :stato, '[]', :gdo, now(), now())`,
    { replacements: { id, nome: `Promo ${id.slice(0, 4)}`, stato: STATO_PROMO.IN_LAVORAZIONE, gdo: idGdo } }
  );
  return id;
}

async function creaTracciato(idPromo: string, nomeFile: string, contenuto: Buffer, nome: string | null = null): Promise<void> {
  await sequelize.query(
    `INSERT INTO "tracciati" ("id_tracciati", "id_promo_tracciati", "context_tracciati", "filename_tracciati", "nome_tracciati", "blobfile_tracciati", "stato_tracciati", "createdat", "updatedat")
     VALUES (:id, :idPromo, :context, :nomeFile, :nome, :contenuto, 'CARICATO', :quando, :quando)`,
    {
      replacements: {
        id: randomUUID(), idPromo, context: JSON.stringify([{ nome_field: 'idLabel', user_value: nomeFile }]), nomeFile, nome, contenuto,
        quando: new Date('2026-10-15T10:00:00Z'),
      },
    }
  );
}

/** Copia congelata di mapToDTO di prima: la dimensione si misurava sul file letto dal database. */
function mapToDTODiPrima(tracciato: TracciatiAttributes, getBlob = true): TracciatiResponseDTO {
  const blob = tracciato.blobfile_tracciati;
  return {
    id: tracciato.id_tracciati as string,
    id_promo: tracciato.id_promo_tracciati as string,
    context: tracciato.context_tracciati,
    filename: tracciato.filename_tracciati,
    nome: tracciato.nome_tracciati || tracciato.filename_tracciati,
    stato: tracciato.stato_tracciati as string,
    ...(getBlob && { blobfile: blob }),
    filesize: blob ? Buffer.from(blob).length : undefined,
    createdat: tracciato.createdat as Date,
    updatedat: tracciato.updatedat as Date,
    caricatoDa: tracciato.caricato_da ? { id: tracciato.caricato_da, nome: null } : null,
  };
}

/** Il vecchio getTracciatiByPromoId senza includeBlob ne includeJson: righe intere, file compreso. */
async function tracciatiDellaPromoDiPrima(idPromo: string): Promise<TracciatiResponseDTO[]> {
  const tracciati = await new TracciatiRepository().findByPromoId(idPromo);
  const [istanta, autori] = await Promise.all([
    statoIstantaTracciati(tracciati.map((t) => t.id_tracciati)),
    nomiAutori(tracciati.map((t) => t.caricato_da)),
  ]);
  return tracciati.map((tracciato) => ({
    ...mapToDTODiPrima(tracciato, false),
    caricatoDa: tracciato.caricato_da ? { id: tracciato.caricato_da, nome: autori.get(tracciato.caricato_da) ?? null } : null,
    istanta: istanta.get(tracciato.id_tracciati),
  }));
}

/** Le query SQL eseguite da `esegui`. */
async function conQuery<T>(esegui: () => Promise<T>): Promise<{ risultato: T; query: string[] }> {
  const query: string[] = [];
  const nome = `query-tracciati-${randomUUID()}`;
  sequelize.addHook('afterQuery', nome, (_opzioni, eseguita) => {
    query.push(String((eseguita as unknown as { sql?: string }).sql));
  });
  try {
    return { risultato: await esegui(), query };
  } finally {
    sequelize.removeHook('afterQuery', nome);
  }
}

/** La lettura dei tracciati non porta il file: blobfile_tracciati compare solo dentro octet_length. */
function senzaFile(query: string[]): void {
  const lettura = query.filter((q) => /FROM "tracciati"/.test(q));
  expect(lettura).toHaveLength(1);
  expect(lettura[0]).toMatch(/octet_length\(/i);
  expect(lettura[0].replace(/octet_length\([^)]*\)/gi, '')).not.toMatch(/blobfile_tracciati/);
}

describeConDatabase('TracciatoService: tracciati senza file su PostgreSQL', () => {
  usaDatabase();
  const service = new TracciatoService();
  const contenuti = {
    lista: Buffer.from(Array.from({ length: 3000 }, (_, i) => (i % 5 === 0 ? 0 : i % 256))),
    vuoto: Buffer.alloc(0),
    piccolo: Buffer.from('PK\u0003\u0004 lista'),
  };
  let idPromo: string;
  let altraPromo: string;

  beforeEach(async () => {
    await svuotaTabelle('gdo', 'promo', 'tracciati', 'tracciati_invio_istanta');
    const idGdo = await creaGdo();
    idPromo = await creaPromo(idGdo);
    altraPromo = await creaPromo(idGdo);
    await creaTracciato(idPromo, '01_SSCN.xlsx', contenuti.lista, 'Lista Superstore');
    await creaTracciato(idPromo, '02_vuoto.xlsx', contenuti.vuoto);
    await creaTracciato(idPromo, '03_CY.xlsx', contenuti.piccolo);
    await creaTracciato(altraPromo, '01_SSCN.xlsx', contenuti.piccolo);
  });

  it('GET dei tracciati della promo senza includeBlob: niente file letto, stessa risposta di prima', async () => {
    const { risultato, query } = await conQuery(() => service.getTracciatiByPromoId(idPromo));

    senzaFile(query);
    expect(JSON.stringify(risultato)).toBe(JSON.stringify(await tracciatiDellaPromoDiPrima(idPromo)));
    // La dimensione e' quella del file, anche vuoto; il file non c'e', come prima
    const perNome = Object.fromEntries(risultato.map((t) => [t.filename, t]));
    expect(perNome['01_SSCN.xlsx'].filesize).toBe(contenuti.lista.length);
    expect(perNome['02_vuoto.xlsx'].filesize).toBe(0);
    expect(perNome['03_CY.xlsx'].filesize).toBe(contenuti.piccolo.length);
    expect(risultato.every((t) => !('blobfile' in t))).toBe(true);
    expect(perNome['01_SSCN.xlsx'].nome).toBe('Lista Superstore');
  });

  it('con includeBlob il file si legge e torna intero, byte nulli compresi', async () => {
    const { risultato, query } = await conQuery(() => service.getTracciatiByPromoId(idPromo, true));

    const lettura = query.filter((q) => /FROM "tracciati"/.test(q));
    expect(lettura[0]).not.toMatch(/octet_length/i);
    const lista = risultato.find((t) => t.filename === '01_SSCN.xlsx');
    expect(Buffer.from(lista?.blobfile as Uint8Array).equals(contenuti.lista)).toBe(true);
    expect(lista?.filesize).toBe(contenuti.lista.length);
  });

  it('getAllTracciati senza includeBlob legge tutti i tracciati senza file, con le stesse dimensioni di prima', async () => {
    const { risultato, query } = await conQuery(() => service.getAllTracciati());

    senzaFile(query);
    const diPrima = (await new TracciatiRepository().findAll()).map((t) => mapToDTODiPrima(t, false));
    expect(JSON.stringify(risultato)).toBe(JSON.stringify(diPrima));
    expect(risultato).toHaveLength(4);
  });

  it('getAllTracciatiPerPromo legge senza file, con le stesse dimensioni di prima', async () => {
    const { risultato, query } = await conQuery(() => service.getAllTracciatiPerPromo(idPromo));

    senzaFile(query);
    const diPrima = (await new TracciatiRepository().findByPromoId(idPromo)).map((t) => mapToDTODiPrima(t, false));
    expect(JSON.stringify(risultato)).toBe(JSON.stringify(diPrima));
  });

  it('getTracciatiByFilters con la promo legge solo i suoi tracciati, col file come prima', async () => {
    const { risultato, query } = await conQuery(() => service.getTracciatiByFilters({ promoId: altraPromo }));

    expect(query.filter((q) => /FROM "tracciati"/.test(q)).every((q) => /WHERE/.test(q))).toBe(true);
    const diPrima = (await new TracciatiRepository().findAll())
      .filter((t) => t.id_promo_tracciati === altraPromo)
      .map((t) => mapToDTODiPrima(t));
    expect(JSON.stringify(risultato)).toBe(JSON.stringify(diPrima));
    expect(risultato).toHaveLength(1);
  });
});
