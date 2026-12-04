import { CAMPI_LETTURA, type CampoLettura, type LetturaBox, type ValoreLetto } from '../../../lib/correzioneVolantino/tipi';
import { type ContestoReferenza, leggiReferenza, type ReferenzaStampata, type RigaReferenza } from './referenzaStampata';

/**
 * Come Fidelity legge una riga di referenze (la stessa lettura degli insight e della consultazione,
 * referenzaStampata.ts) e, a richiesta, da quali campi grezzi viene ogni valore: serve alla pagina di
 * correzione del volantino per far vedere al Superadmin cosa cambia toccando un campo.
 *
 * Le fonti si trovano togliendo un campo alla volta e rileggendo la riga: un campo è fonte di un
 * valore se senza di lui il valore cambia. Non tocca la lettura (nessun ramo in più in
 * referenzaStampata.ts) e segue da sola ogni sua regola, anche quelle che verranno. Un valore che
 * due campi danno uguale (uno di riserva all'altro) non ha fonti finché ci sono entrambi: la pagina
 * lo dice ("da più campi"). Funzioni pure.
 */

type Dati = Record<string, unknown>;

const oggetto = (valore: unknown): Dati | null => {
  if (valore && typeof valore === 'object' && !Array.isArray(valore)) return valore as Dati;
  if (typeof valore === 'string') {
    try {
      const letto = JSON.parse(valore);
      return letto && typeof letto === 'object' && !Array.isArray(letto) ? letto as Dati : null;
    } catch {
      return null;
    }
  }
  return null;
};

const valoriDi = (letta: ReferenzaStampata): Record<CampoLettura, ValoreLetto['valore']> => ({
  nome: letta.nome,
  marca: letta.marca,
  formato: letta.formato,
  codice: letta.codice,
  ean: letta.ean,
  prezzo: letta.prezzo,
  barrato: letta.barrato,
  sconto: letta.sconto,
  prezzoCalcolato: letta.prezzoCalcolato ?? null,
  meccanica: letta.meccanica,
  sottocosto: letta.sottocosto,
});

/** Le varianti della riga con un campo grezzo tolto, ciascuna col nome del campo. */
function varianti(riga: RigaReferenza): Array<{ fonte: string; riga: RigaReferenza }> {
  const elenco: Array<{ fonte: string; riga: RigaReferenza }> = [];
  const dati = oggetto(riga.data_fields);
  if (dati) {
    for (const chiave of Object.keys(dati)) {
      const senza = { ...dati };
      delete senza[chiave];
      elenco.push({ fonte: `data_fields.${chiave}`, riga: { ...riga, data_fields: senza } });
    }
  }
  if (Array.isArray(riga.compiled_fields)) {
    riga.compiled_fields.forEach((_campo, indice) => {
      const senza = (riga.compiled_fields as unknown[]).filter((_voce, altro) => altro !== indice);
      elenco.push({ fonte: `compiled_fields[${indice}]`, riga: { ...riga, compiled_fields: senza } });
    });
  }
  if (typeof riga.meccanica === 'string' && riga.meccanica.trim() !== '') {
    elenco.push({ fonte: 'meccanica', riga: { ...riga, meccanica: '' } });
  }
  if (Array.isArray(riga.group_elements) && riga.group_elements.length > 0) {
    elenco.push({ fonte: 'group_elements', riga: { ...riga, group_elements: [] } });
  }
  return elenco;
}

/** La lettura del box com'è; con `conFonti` anche i campi da cui viene ogni valore. */
export function letturaBox(riga: RigaReferenza, contesto: ContestoReferenza, conFonti = false): LetturaBox {
  const letta = leggiReferenza(riga, contesto);
  const valori = valoriDi(letta);
  const fonti = new Map<CampoLettura, string[]>(CAMPI_LETTURA.map(campo => [campo, []]));
  if (conFonti) {
    for (const variante of varianti(riga)) {
      const senza = valoriDi(leggiReferenza(variante.riga, contesto));
      for (const campo of CAMPI_LETTURA) {
        if (senza[campo] !== valori[campo]) fonti.get(campo)?.push(variante.fonte);
      }
    }
  }
  const voce = (campo: CampoLettura): ValoreLetto => ({ valore: valori[campo], fonti: fonti.get(campo) ?? [] });
  return {
    nome: voce('nome'),
    marca: voce('marca'),
    formato: voce('formato'),
    codice: voce('codice'),
    ean: voce('ean'),
    prezzo: voce('prezzo'),
    barrato: voce('barrato'),
    sconto: voce('sconto'),
    prezzoCalcolato: voce('prezzoCalcolato'),
    meccanica: voce('meccanica'),
    sottocosto: voce('sottocosto'),
    prodotti: letta.prodotti.length,
  };
}
