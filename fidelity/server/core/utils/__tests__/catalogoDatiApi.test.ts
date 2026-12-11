import { describe, expect, it } from 'vitest';
import { NOMI_LIBERI, nomiLiberiDi } from '../apiQuery';
import {
  MAX_RIGHE_LETTE,
  arrotonda,
  campiUrlDi,
  catalogoDi,
  conCampiLiberi,
  inSnakeCase,
  datoDi,
  descrivi,
  giorno,
  intero,
  numero,
  percentuale,
  promozione,
  riferimento,
  testo,
  urlCompleto,
  type DatoApi,
} from '../catalogoDatiApi';
import { SORGENTI_PROVA } from '../datiProvaApi';
import { creaFonte, datiDiProva } from './catalogoDiProva';

// Le regole comuni del catalogo delle API (spec fidelity/api-per-gdo): i dati li dichiara la libreria agenzia
// dell'installazione, qui si provano il catalogo pronto, la lettura per date e la forma comune.

describe('catalogo dell\'installazione', () => {
  it('senza dati dichiarati il catalogo è vuoto', () => {
    expect(catalogoDi(undefined)).toEqual([]);
    expect(catalogoDi(null)).toEqual([]);
    expect(catalogoDi([])).toEqual([]);
  });

  it('i dati dichiarati restano nel loro ordine e si trovano per codice', () => {
    const catalogo = catalogoDi(datiDiProva(creaFonte()));
    expect(catalogo.map(d => d.codice)).toEqual(['elementi', 'dettagli', 'scheda', 'eventi', 'costosi']);
    expect(datoDi(catalogo, 'dettagli')?.titolo).toBe('Dettagli');
    expect(datoDi(catalogo, 'non_esiste')).toBeUndefined();
    expect(datoDi([], 'elementi')).toBeUndefined();
  });

  it('un dato senza validità resta com\'è; uno con validità ha in più valida_dal, valida_al e valida_come', () => {
    const dati = datiDiProva(creaFonte());
    const catalogo = catalogoDi(dati);
    expect(datoDi(catalogo, 'dettagli')).toBe(dati[1]);
    expect(datoDi(catalogo, 'elementi')!.parametri.map(p => p.nome)).toEqual(['cerca', 'valida_dal', 'valida_al', 'valida_come']);
  });

  it('la descrizione non porta le funzioni di lettura', () => {
    for (const dato of catalogoDi(datiDiProva(creaFonte()))) {
      const descritto = descrivi(dato);
      expect(descritto).not.toHaveProperty('leggi');
      expect(descritto).not.toHaveProperty('completaPagina');
      expect(descritto.campi).toBe(dato.campi);
    }
  });
});

describe('lettura per date dei dati con validità', () => {
  const leggiElementi = async (parametri: Record<string, unknown>, righe?: Record<string, unknown>[]) => {
    const fonte = creaFonte();
    if (righe) fonte.elementi.mockResolvedValue(righe);
    const elementi = datoDi(catalogoDi(datiDiProva(fonte)), 'elementi')!;
    return elementi.leggi(SORGENTI_PROVA, parametri, 'gdo-1') as Promise<Record<string, unknown>[]>;
  };

  it('senza date è un errore PARAMETRO_MANCANTE su valida_dal', async () => {
    await expect(leggiElementi({})).rejects.toMatchObject({ details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });
  });

  it('tiene le righe valide nell\'intervallo, dalla validità che comincia più tardi', async () => {
    expect((await leggiElementi({ valida_dal: '2026-01-01', valida_al: '2026-12-31' })).map(r => r.id)).toEqual(['e2', 'e1']);
    expect((await leggiElementi({ valida_al: '2026-11-15' })).map(r => r.id)).toEqual(['e1']);
    // e1 non ha una fine: vale ancora nel 2027
    expect((await leggiElementi({ valida_dal: '2027-01-01' })).map(r => r.id)).toEqual(['e1']);
  });

  it('una riga ripetuta esce una volta sola; senza data di inizio va in fondo, senza nessuna data resta fuori', async () => {
    const righe = [
      { id: 'a', periodo: { dal: '2026-01-01', al: null } },
      { id: 'b', periodo: { dal: null, al: '2026-12-31' } },
      { id: 'a', periodo: { dal: '2026-01-01', al: null } },
      { id: 'c', periodo: { dal: '2026-05-01', al: null } },
      { id: 'd', periodo: { dal: null, al: null } },
    ];
    expect((await leggiElementi({ valida_dal: '2026-06-01' }, righe)).map(r => r.id)).toEqual(['c', 'a', 'b']);
  });

  it(`si ferma a ${MAX_RIGHE_LETTE} righe`, async () => {
    const tante = Array.from({ length: MAX_RIGHE_LETTE + 10 }, (_, i) => ({ id: `r${i}`, periodo: { dal: '2026-01-01', al: null } }));
    expect(await leggiElementi({ valida_dal: '2026-06-01' }, tante)).toHaveLength(MAX_RIGHE_LETTE);
  });
});

describe('forma comune', () => {
  it('le date escono come AAAA-MM-GG, il giorno a Roma', () => {
    expect(giorno('2026-10-01')).toBe('2026-10-01');
    expect(giorno('2026-09-30T22:00:00.000Z')).toBe('2026-10-01');
    expect(giorno(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(giorno('')).toBeNull();
    expect(giorno(null)).toBeNull();
    expect(giorno('boh')).toBeNull();
  });

  it('un testo vuoto o un oggetto valgono null, mai ""', () => {
    expect(testo('  pasta  ')).toBe('pasta');
    expect(testo(12)).toBe('12');
    expect(testo('   ')).toBeNull();
    expect(testo({ a: 1 })).toBeNull();
    expect(testo(undefined)).toBeNull();
  });

  it('i numeri si leggono anche all\'italiana; percentuali e arrotondamenti al decimale chiesto', () => {
    expect(numero('1,99')).toBe(1.99);
    expect(numero(' 2.5 ')).toBe(2.5);
    expect(numero('')).toBeNull();
    expect(numero(Number.NaN)).toBeNull();
    expect(numero('dieci')).toBeNull();
    expect(percentuale(25.2134)).toBe(25.21);
    expect(arrotonda('0,123456', 4)).toBe(0.1235);
    expect(arrotonda(null, 2)).toBeNull();
    expect(intero('3,9')).toBe(3);
    expect(intero('x')).toBeNull();
  });

  it('un riferimento ha sempre id e nome, o vale null se mancano tutti e due', () => {
    expect(riferimento('a1', 'Toscana')).toEqual({ id: 'a1', nome: 'Toscana' });
    expect(riferimento(null, 'Toscana')).toEqual({ id: null, nome: 'Toscana' });
    expect(riferimento(null, '')).toBeNull();
  });

  it('la promozione ha sempre gli stessi campi; il codice dell\'iniziativa, se manca, viene dal nome', () => {
    const s = { codiceIniziativa: (nome: string) => (nome.startsWith('P26') ? nome.slice(0, 5) : null) };
    expect(promozione(s, { id: 'p1', nome: 'P2620_KIT', dal: '2026-10-26T00:00:00.000Z', al: null })).toEqual({
      id: 'p1', nome: 'P2620_KIT', codice_iniziativa: 'P2620', valida_dal: '2026-10-26', valida_al: null,
    });
    expect(promozione(s, { id: 'p2', nome: 'P2620_KIT', codiceIniziativa: 'A1' }).codice_iniziativa).toBe('A1');
    expect(promozione(s, {})).toEqual({ id: null, nome: null, codice_iniziativa: null, valida_dal: null, valida_al: null });
  });
});

describe('indirizzi completi', () => {
  it('i campi url del dato sono quelli di primo livello, gli elenchi di url e i campi url delle voci', () => {
    const [elementi, dettagli] = datiDiProva(creaFonte()) as DatoApi[];
    expect([...campiUrlDi(elementi)]).toEqual(['anteprima', 'foto', 'allegati.indirizzo', 'riepilogo.voci.logo']);
    expect([...campiUrlDi(dettagli)]).toEqual([]);
  });

  it('un percorso relativo esce con l\'origine; uno già completo, vuoto o che non è un percorso resta com\'è', () => {
    expect(urlCompleto('/olimpo/foto/a?id=1', 'https://fidelity.test/')).toBe('https://fidelity.test/olimpo/foto/a?id=1');
    expect(urlCompleto('https://altro.it/a.jpg', 'https://fidelity.test')).toBe('https://altro.it/a.jpg');
    expect(urlCompleto('//cdn.it/a.jpg', 'https://fidelity.test')).toBe('//cdn.it/a.jpg');
    expect(urlCompleto(null, 'https://fidelity.test')).toBeNull();
    expect(urlCompleto('abc', 'https://fidelity.test')).toBe('abc');
  });
});

describe('campi dell\'installazione al primo livello', () => {
  it('i nomi diventano snake_case', () => {
    expect(inSnakeCase('combinazioneAssegnata')).toBe('combinazione_assegnata');
    expect(inSnakeCase('M_FID')).toBe('m_fid');
    expect(inSnakeCase('prezzo_base_KgL')).toBe('prezzo_base_kg_l');
    expect(inSnakeCase('tipo_sconto_MM')).toBe('tipo_sconto_mm');
    expect(inSnakeCase('promoId')).toBe('promo_id');
    expect(inSnakeCase('XMLFile')).toBe('xml_file');
    expect(inSnakeCase('punti2')).toBe('punti2');
    expect(inSnakeCase('codice pdv-1')).toBe('codice_pdv_1');
    expect(inSnakeCase('ean_referenza')).toBe('ean_referenza');
  });

  it('escono dopo i campi della riga, con i valori dell\'installazione; vince il campo della riga, poi il nome già in snake_case', () => {
    const riga = { id: 'b1', prezzo: 2.05, meccanica: 'prezzo' };
    const dati = { M_FID: 1, prezzo: 2.39, combinazioneAssegnata: 'TP_MM_KgL', m_fid: 0, punti_due: '', range: null, __proto__x: 1 };

    const completa = conCampiLiberi(riga, dati);

    expect(Object.keys(completa)).toEqual(['id', 'prezzo', 'meccanica', 'm_fid', 'combinazione_assegnata', 'punti_due', 'range', 'proto_x']);
    expect(completa).toMatchObject({ prezzo: 2.05, meccanica: 'prezzo', m_fid: 0, combinazione_assegnata: 'TP_MM_KgL', punti_due: '', range: null });
    expect(nomiLiberiDi(completa)).toEqual(['m_fid', 'combinazione_assegnata', 'punti_due', 'range', 'proto_x']);
    // La riga di partenza non cambia; i nomi dichiarati non escono in JSON
    expect(riga).toEqual({ id: 'b1', prezzo: 2.05, meccanica: 'prezzo' });
    expect(JSON.stringify(completa)).not.toContain('NOMI');
    expect(Object.getOwnPropertySymbols(completa)).toEqual([NOMI_LIBERI]);
  });

  it('un nome vietato non entra e niente tocca il prototipo; senza campi dell\'installazione la riga non ne dichiara', () => {
    const vietati = conCampiLiberi({ id: 'b1' }, JSON.parse('{"constructor": 2, "prototype": 3, "Constructor": 4, "__proto__": {"x": 1}}'));
    // __proto__ in snake_case è proto: un campo come gli altri
    expect(Object.keys(vietati)).toEqual(['id', 'proto']);
    expect(Object.getPrototypeOf(vietati)).toBe(Object.prototype);
    expect(nomiLiberiDi(vietati)).toEqual(['proto']);
    expect(nomiLiberiDi(conCampiLiberi({ id: 'b1' }, null))).toEqual([]);
  });
});
