import { describe, expect, it } from 'vitest';
import {
  chiaveCoppia,
  codiceDoppio,
  codiciDoppi,
  coppieMembro,
  eProxy,
  eSuProxy,
  MESSAGGIO_AVVIO_PROXY,
  pezziDellaCombinazione,
  problemiVoce,
  proxyCheContengono,
  proxyDaVoci,
  type ProxyNoti,
  type VoceAnagrafica,
} from '../areeCanali/proxy';

// Canali di una GDO Conad: SSCNCY e' il proxy del RIL (Superstore, Conad, City)
const SS: VoceAnagrafica = { id: 'ss', codice: 'SS', nome: 'Superstore', membri: [] };
const CN: VoceAnagrafica = { id: 'cn', codice: 'CN', nome: 'Conad', membri: [] };
const CY: VoceAnagrafica = { id: 'cy', codice: 'CY', nome: 'City', membri: [] };
const SSCNCY: VoceAnagrafica = { id: 'sscncy', codice: 'SSCNCY', nome: 'Superstore + Conad + City', membri: ['ss', 'cn', 'cy'] };
const canali = [SS, CN, CY, SSCNCY];

const proxy: ProxyNoti = {
  canali: new Map([['sscncy', ['ss', 'cn', 'cy']]]),
  aree: new Map([['toli', ['to', 'li']]]),
};

describe('proxy di canali e aree', () => {
  it('un proxy ha almeno due membri', () => {
    expect(eProxy(['ss', 'cn'])).toBe(true);
    expect(eProxy(['ss'])).toBe(false);
    expect(eProxy([])).toBe(false);
    expect(eProxy(null)).toBe(false);
  });

  it('i proxy si leggono dall\'anagrafica', () => {
    const { canali: perCanale, aree } = proxyDaVoci(canali, [{ id: 'to', codice: 'TO', nome: 'Toscana', membri: [] }]);
    expect([...perCanale]).toEqual([['sscncy', ['ss', 'cn', 'cy']]]);
    expect(aree.size).toBe(0);
  });

  // TASK-2a519749: un design su un proxy e' un kit maschera (lib/areeCanali/maschera.ts)
  it('un kit sta su un proxy se il canale o l\'area sono un proxy; un membro non lo e\'', () => {
    expect(eSuProxy({ guidCanale: 'sscncy', guidArea: 'la' }, proxy)).toBe(true);
    expect(eSuProxy({ guidCanale: 'ss', guidArea: 'toli' }, proxy)).toBe(true);
    expect(eSuProxy({ guidCanale: 'ss', guidArea: 'la' }, proxy)).toBe(false);
    expect(eSuProxy({}, proxy)).toBe(false);
  });

  it('il rifiuto dell\'avvio senza scelta dei membri rimanda al plugin di produzione', () => {
    expect(MESSAGGIO_AVVIO_PROXY).toContain('plugin di produzione');
    expect(MESSAGGIO_AVVIO_PROXY).not.toContain('pezz');
  });

  it('le coppie di una combinazione proxy sono quelle dei membri, canali per aree', () => {
    expect(coppieMembro('sscncy', 'la', proxy)).toEqual([['ss', 'la'], ['cn', 'la'], ['cy', 'la']]);
    expect(coppieMembro('ss', 'toli', proxy)).toEqual([['ss', 'to'], ['ss', 'li']]);
    expect(coppieMembro('sscncy', 'toli', proxy)).toHaveLength(6);
    expect(coppieMembro('ss', 'la', proxy)).toEqual([['ss', 'la']]);
  });
});

describe('combinazioni membro di una combinazione proxy, per la pagina Aree e canali', () => {
  it('la pagina dice quali combinazioni membro ci sono e quali mancano', () => {
    const combinazioni = [
      { id: 'c1', id_canale: 'ss', id_area: 'la', stato: 'ATTIVO' },
      { id: 'c2', id_canale: 'cn', id_area: 'la', stato: 'DISATTIVO' },
    ];
    expect(pezziDellaCombinazione({ id_canale: 'sscncy', id_area: 'la' }, proxy, combinazioni)).toEqual([
      { idCanale: 'ss', idArea: 'la', combinazione: combinazioni[0], attiva: true },
      { idCanale: 'cn', idArea: 'la', combinazione: combinazioni[1], attiva: false },
      { idCanale: 'cy', idArea: 'la', combinazione: undefined, attiva: false },
    ]);
    expect(chiaveCoppia('ss', 'la')).toBe('ss|la');
  });
});

describe('salvataggio di un canale o di un\'area', () => {
  it('un proxy nuovo con membri validi si salva', () => {
    const nuovo = { id: 'n1', codice: 'SSCN', membri: ['ss', 'cn'] };
    expect(problemiVoce('canale', nuovo, canali, null)).toEqual([]);
  });

  it('un solo membro, un membro ripetuto, sé stesso, un proxy o una voce di un\'altra GDO non vanno', () => {
    expect(problemiVoce('canale', { id: 'n1', codice: 'X1', membri: ['ss'] }, canali)).toEqual(['Un proxy ha almeno 2 membri.']);
    expect(problemiVoce('canale', { id: 'n1', codice: 'X1', membri: ['ss', 'ss'] }, canali)).toContain('Un membro non può comparire due volte.');
    expect(problemiVoce('canale', { id: 'n1', codice: 'X1', membri: ['n1', 'ss'] }, canali)).toContain('Un proxy non può essere membro di sé stesso.');
    expect(problemiVoce('canale', { id: 'n1', codice: 'X1', membri: ['sscncy', 'ss'] }, canali))
      .toContain('Superstore + Conad + City è a sua volta un proxy: non può essere membro.');
    expect(problemiVoce('area', { id: 'n1', codice: 'X1', membri: ['altrove', 'to'] }, [{ id: 'to', codice: 'TO', nome: 'Toscana', membri: [] }]))
      .toContain('Un membro non è fra le aree della GDO.');
  });

  it('un codice già usato nella GDO si rifiuta, senza distinguere le maiuscole', () => {
    expect(problemiVoce('canale', { id: 'n1', codice: ' ss ', membri: [] }, canali)).toEqual(['Il codice ss è già usato dal canale Superstore.']);
  });

  it('una voce già doppia si modifica se non cambia codice', () => {
    const doppia: VoceAnagrafica = { id: 'lo2', codice: 'LO', nome: 'Lombardia', membri: [] };
    const aree = [{ id: 'lo1', codice: 'LO', nome: 'Lombardia', membri: [] }, doppia];
    expect(problemiVoce('area', { id: 'lo2', codice: 'LO', membri: [] }, aree, doppia)).toEqual([]);
  });

  it('il tipo non cambia dopo la creazione', () => {
    expect(problemiVoce('canale', { id: 'ss', codice: 'SS', membri: ['cn', 'cy'] }, canali, SS))
      .toContain('Una voce esistente non diventa un proxy: crea un proxy nuovo.');
    expect(problemiVoce('canale', { id: 'sscncy', codice: 'SSCNCY', membri: [] }, canali, SSCNCY))
      .toContain('Un proxy resta un proxy: per tornare a una voce normale eliminalo e creane una nuova.');
  });

  it('un membro di un proxy non si elimina finché il proxy lo contiene', () => {
    expect(proxyCheContengono('cn', canali)).toEqual([SSCNCY]);
    expect(proxyCheContengono('sscncy', canali)).toEqual([]);
  });

  it('i codici doppi si trovano senza distinguere le maiuscole', () => {
    const doppi = codiciDoppi([{ codice: 'LO' }, { codice: 'lo' }, { codice: 'TO' }]);
    expect(codiceDoppio('Lo', doppi)).toBe(true);
    expect(codiceDoppio('TO', doppi)).toBe(false);
  });
});
