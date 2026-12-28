import { describe, expect, it } from 'vitest';
import {
  assiMaschera,
  combinazioniMaschera,
  costruisciMaschera,
  destinatariPropagazione,
  eSuMaschera,
  kitSuCombinazioniRiservate,
  messaggioCombinazioneRiservata,
  pilotaCambiato,
  prodotto,
  propagazioneDa,
  riscriviMetaCorreggo,
  selezioneDaRichiesta,
  selezioneDelKit,
  stessaScelta,
  validaSelezione,
  type KitMascheraDati,
} from '../areeCanali/maschera';
import { chiaveCoppia, type ProxyNoti } from '../areeCanali/proxy';

// TASK-2a519749: il RIL Conad sta sul canale maschera SSCNCY (Superstore, Conad, City) e sull'area
// LA, che non e' una maschera. Il kit si avvia scegliendo i membri: un runtime per combinazione.
const PROXY: ProxyNoti = {
  canali: new Map([['sscncy', ['ss', 'cn', 'cy']]]),
  aree: new Map([['toli', ['to', 'li']]]),
};
const RIL = { guidCanale: 'sscncy', guidArea: 'la' };
const TUTTE = new Set(['ss|la', 'cn|la', 'cy|la']);

describe('assi e prodotto di un kit maschera', () => {
  it('canale maschera e area normale: i membri del canale per l\'area del design', () => {
    expect(eSuMaschera(RIL, PROXY)).toBe(true);
    expect(assiMaschera(RIL, PROXY)).toEqual({ guidCanale: 'sscncy', guidArea: 'la', canali: ['ss', 'cn', 'cy'], aree: ['la'] });
  });

  it('due assi maschera: il prodotto completo, prima per canale', () => {
    const assi = assiMaschera({ guidCanale: 'sscncy', guidArea: 'toli' }, PROXY);
    expect(prodotto(assi.canali, assi.aree).map(c => chiaveCoppia(c.guidCanale, c.guidArea))).toEqual([
      'ss|to', 'ss|li', 'cn|to', 'cn|li', 'cy|to', 'cy|li',
    ]);
  });

  it('un design normale non e\' una maschera', () => {
    expect(eSuMaschera({ guidCanale: 'ss', guidArea: 'la' }, PROXY)).toBe(false);
  });

  it('le combinazioni dicono quali sono disponibili', () => {
    const combinazioni = combinazioniMaschera(assiMaschera(RIL, PROXY), new Set(['ss|la', 'cy|la']));
    expect(combinazioni).toEqual([
      { guidCanale: 'ss', guidArea: 'la', disponibile: true },
      { guidCanale: 'cn', guidArea: 'la', disponibile: false },
      { guidCanale: 'cy', guidArea: 'la', disponibile: true },
    ]);
  });
});

describe('selezione dell\'avvio', () => {
  const assi = assiMaschera(RIL, PROXY);
  const selezione = (canali: string[], aree: string[], pilotaCanale: string, pilotaArea: string) => ({ canali, aree, pilotaCanale, pilotaArea });

  it('una scelta valida esce nell\'ordine di FP, con il pilota e le combinazioni da creare', () => {
    const esito = validaSelezione(assi, selezione(['cy', 'ss'], ['la'], 'ss', 'la'), TUTTE);
    expect(esito).toEqual({
      ok: true,
      scelta: { canali: ['ss', 'cy'], aree: ['la'] },
      pilota: { guidCanale: 'ss', guidArea: 'la' },
      combinazioni: [{ guidCanale: 'ss', guidArea: 'la' }, { guidCanale: 'cy', guidArea: 'la' }],
    });
  });

  it('un membro estraneo alla maschera non va', () => {
    const esito = validaSelezione(assi, selezione(['ss', 'xx'], ['la'], 'ss', 'la'), TUTTE);
    expect(esito.ok).toBe(false);
  });

  it('un\'area diversa da quella del design, sull\'asse non maschera, non va', () => {
    const esito = validaSelezione(assi, selezione(['ss'], ['to'], 'ss', 'to'), new Set(['ss|to']));
    expect(esito.ok).toBe(false);
  });

  it('il pilota fuori dalla scelta non va', () => {
    const esito = validaSelezione(assi, selezione(['ss', 'cn'], ['la'], 'cy', 'la'), TUTTE);
    expect(esito).toMatchObject({ ok: false, error: 'Il pilota deve essere una delle combinazioni scelte.' });
  });

  it('scelta vuota: non va', () => {
    expect(validaSelezione(assi, selezione([], ['la'], 'ss', 'la'), TUTTE).ok).toBe(false);
  });

  it('una combinazione non disponibile blocca l\'avvio e si elenca', () => {
    const esito = validaSelezione(assi, selezione(['ss', 'cn'], ['la'], 'ss', 'la'), new Set(['ss|la']));
    expect(esito).toMatchObject({ ok: false, combinazioniMancanti: [{ guidCanale: 'cn', guidArea: 'la' }] });
  });

  it('la selezione si legge dalla richiesta solo se ha la forma del contratto', () => {
    expect(selezioneDaRichiesta({ canali: ['ss'], aree: ['la'], pilotaCanale: 'ss', pilotaArea: 'la' }))
      .toEqual({ canali: ['ss'], aree: ['la'], pilotaCanale: 'ss', pilotaArea: 'la' });
    expect(selezioneDaRichiesta({ canali: 'ss', aree: ['la'], pilotaCanale: 'ss', pilotaArea: 'la' })).toBeNull();
    expect(selezioneDaRichiesta({ canali: ['ss'], aree: ['la'] })).toBeNull();
    expect(selezioneDaRichiesta(undefined)).toBeNull();
  });

  it('stessa scelta e stesso pilota, in qualsiasi ordine; scelta o pilota diversi no', () => {
    const esistente = selezione(['ss', 'cn'], ['la'], 'ss', 'la');
    expect(stessaScelta(esistente, selezione(['cn', 'ss'], ['la'], 'ss', 'la'))).toBe(true);
    expect(stessaScelta(esistente, selezione(['ss', 'cn', 'cy'], ['la'], 'ss', 'la'))).toBe(false);
    expect(stessaScelta(esistente, selezione(['ss', 'cn'], ['la'], 'cn', 'la'))).toBe(false);
  });
});

const KIT: KitMascheraDati = {
  id: 'km1',
  canaliScelti: ['ss', 'cn', 'cy'],
  areeScelte: ['la'],
  idPilota: 'rt-cn',
  tipiDiExportInKit: [],
  figli: [
    { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
    { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_REVISIONE' },
    { guidIdRuntime: 'rt-cy', guidCanale: 'cy', guidArea: 'la', stato: 'ELIMINATO' },
  ],
};

describe('oggetto maschera', () => {
  it('non avviato: assi e combinazioni, senza scelta, pilota e figli', () => {
    const maschera = costruisciMaschera({ assi: assiMaschera(RIL, PROXY), titolo: 'RIL', attive: TUTTE });
    expect(maschera).toEqual({
      guidIdKitMaschera: null,
      guidCanaleMaschera: 'sscncy',
      guidAreaMaschera: 'la',
      titolo: 'RIL',
      canali: ['ss', 'cn', 'cy'],
      aree: ['la'],
      combinazioni: combinazioniMaschera(assiMaschera(RIL, PROXY), TUTTE),
    });
    expect(Object.keys(maschera)).not.toContain('scelta');
  });

  it('avviato: scelta, pilota e figli vivi, senza gli eliminati', () => {
    const maschera = costruisciMaschera({ assi: assiMaschera(RIL, PROXY), titolo: 'RIL', attive: TUTTE, kit: KIT, tipiDiExportInKit: [{ tipoDiExportGuidID: 't1' }] });
    expect(maschera.guidIdKitMaschera).toBe('km1');
    expect(maschera.scelta).toEqual({ canali: ['ss', 'cn', 'cy'], aree: ['la'] });
    expect(maschera.pilota).toEqual({ guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la' });
    expect(maschera.figli?.map(f => f.guidIdRuntime)).toEqual(['rt-ss', 'rt-cn']);
    expect(maschera.tipiDiExportInKit).toEqual([{ tipoDiExportGuidID: 't1' }]);
  });

  it('la selezione del kit e\' la scelta con il pilota attuale', () => {
    expect(selezioneDelKit(KIT)).toEqual({ canali: ['ss', 'cn', 'cy'], aree: ['la'], pilotaCanale: 'cn', pilotaArea: 'la' });
  });
});

describe('propagazione del materiale', () => {
  it('pilota: solo il pilota', () => {
    expect(destinatariPropagazione(KIT, 'pilota')).toEqual(['rt-cn']);
  });

  it('tutti: i figli vivi, il pilota per primo, esclusi gli ELIMINATO', () => {
    expect(destinatariPropagazione(KIT, 'tutti')).toEqual(['rt-cn', 'rt-ss']);
  });

  it('assente o sconosciuta vale tutti', () => {
    expect(propagazioneDa(undefined)).toBe('tutti');
    expect(propagazioneDa('boh')).toBe('tutti');
    expect(propagazioneDa('tutti')).toBe('tutti');
    expect(propagazioneDa('pilota')).toBe('pilota');
  });

  it('il pilota atteso diverso da quello di FP blocca; assente no', () => {
    expect(pilotaCambiato('rt-ss', 'rt-cn')).toBe(true);
    expect(pilotaCambiato('rt-cn', 'rt-cn')).toBe(false);
    expect(pilotaCambiato(undefined, 'rt-cn')).toBe(false);
    expect(pilotaCambiato('', 'rt-cn')).toBe(false);
  });
});

describe('meta Correggo per destinatario', () => {
  const meta = {
    promo: { titolo: 'RIL 12_CN_LA', classificatore: 'RIL 12', guidIdKitRuntime: 'km1', guidIdPromo: 'p1', idLavorazioneIstanta: 7 },
    pagine: [{ numero: 1 }],
    lista: [],
  };

  it('guid del runtime e sigle del destinatario, il resto invariato', () => {
    const riscritto = JSON.parse(riscriviMetaCorreggo(JSON.stringify(meta), { guidIdRuntime: 'rt-ss', siglaCanale: 'SS', siglaArea: 'LA' }, { siglaCanale: 'CN', siglaArea: 'LA' }));
    expect(riscritto.promo).toEqual({ ...meta.promo, titolo: 'RIL 12_SS_LA', guidIdKitRuntime: 'rt-ss' });
    expect(riscritto.pagine).toEqual(meta.pagine);
    expect(Object.keys(riscritto.promo)).not.toContain('canale');
  });

  it('senza le sigle di origine il titolo si ricompone dal classificatore', () => {
    const riscritto = JSON.parse(riscriviMetaCorreggo(meta, { guidIdRuntime: 'rt-cy', siglaCanale: 'CY', siglaArea: 'LA' }));
    expect(riscritto.promo.titolo).toBe('RIL 12_CY_LA');
    expect(riscritto.promo.guidIdKitRuntime).toBe('rt-cy');
  });

  it('un meta senza promo o non JSON resta com\'e\'', () => {
    expect(riscriviMetaCorreggo('{"lista":[]}', { guidIdRuntime: 'x', siglaCanale: 'A', siglaArea: 'B' })).toBe('{"lista":[]}');
    expect(riscriviMetaCorreggo('non json', { guidIdRuntime: 'x', siglaCanale: 'A', siglaArea: 'B' })).toBe('non json');
  });
});

describe('riserva delle combinazioni dei figli', () => {
  const figlio = { guidIdRuntime: 'rt-ss', titolo: 'RIL', guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la' };

  it('un kit normale sulla combinazione di un figlio, stesso raccoglitore e formato: riservata', () => {
    const vol = { titolo: 'VOL SS LA', guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la' };
    const coppie = kitSuCombinazioniRiservate([vol], [figlio]);
    expect(coppie).toEqual([[vol, figlio]]);
    expect(messaggioCombinazioneRiservata(coppie)).toContain('"VOL SS LA" e "RIL"');
  });

  it('formato, raccoglitore o combinazione diversi, o nessun figlio: libera', () => {
    const base = { guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la' };
    expect(kitSuCombinazioniRiservate([{ ...base, guidFormato: 'f2' }], [figlio])).toEqual([]);
    expect(kitSuCombinazioniRiservate([{ ...base, guidIdRaccoglitore: 'r2' }], [figlio])).toEqual([]);
    expect(kitSuCombinazioniRiservate([{ ...base, guidCanale: 'cn' }], [figlio])).toEqual([]);
    expect(kitSuCombinazioniRiservate([base], [])).toEqual([]);
  });
});
