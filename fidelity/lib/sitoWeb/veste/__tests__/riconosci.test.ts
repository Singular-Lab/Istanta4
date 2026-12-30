import { describe, expect, it } from 'vitest';
import { bastano, riconosci } from '../riconosci';
import { grafica } from './finti';

const segni = (parola: string, tratti = 10): string[] => parola.split('').map(lettera => `${tratti}.${lettera}`);

const estate = grafica('estate', segni('ESTAIBL'), { testo: 'Estate da bere' });
const inverno = grafica('inverno', segni('INVERO'), { testo: 'Inverno' });

describe('riconoscimento di una grafica', () => {
  it('la trova anche con qualche sagoma in meno o in più, e con le lettere in un altro ordine', () => {
    expect(riconosci([...segni('ESTAIB'), 'riga..0>1'], [inverno, estate], 'titolo')).toBe(estate);
    expect(riconosci([...segni('LBIATSEQ'), 'riga..0>1'], [inverno, estate], 'titolo')).toBe(estate);
  });

  it('sotto i quattro quinti dei segni, in un senso o nell\'altro, non è lei', () => {
    const dieci = grafica('dieci', segni('ABCDEFGHIL'), { testo: 'Lettere' });
    expect(riconosci(segni('ABCDEFGH'), [dieci], 'titolo')).toBe(dieci);
    expect(riconosci(segni('ABCDEFG'), [dieci], 'titolo')).toBeNull();
    // Le stesse lettere ci sono tutte, ma sparse in una frase più lunga
    expect(riconosci(segni('ABCDEFGHILMNOPQ'), [dieci], 'titolo')).toBeNull();
  });

  it('se nessuno ha scritto che cosa dice, serve la stessa grafica pezzo per pezzo', () => {
    const quaranta = grafica('40', [...segni('SCONTIDEL4%0'), 'riga..0>1>2'], { ruolo: 'testata' });
    expect(riconosci(quaranta.segni, [quaranta], 'testata')).toBe(quaranta);
    expect(riconosci([...segni('SCONTIDEL5%0'), 'riga..0>1>2'], [quaranta], 'testata')).toBeNull();
    // "10%" e "100%": le stesse sagome, un'altra riga
    expect(riconosci([...segni('SCONTIDEL4%0'), 'riga..0>1>2>2'], [quaranta], 'testata')).toBeNull();
    expect(riconosci([...segni('SCONTIDEL5%0'), 'riga..0>1>2'], [{ ...quaranta, testo: '' }], 'testata')?.id).toBe('40');
  });

  it('una sagoma sola basta se è complessa, tre lettere semplici no', () => {
    expect(bastano(['60.a'])).toBe(true);
    expect(bastano(['59.a'])).toBe(false);
    expect(bastano(segni('ABCD', 7))).toBe(true);
    expect(riconosci(['231.a'], [grafica('bis', ['231.a'])], 'titolo')?.id).toBe('bis');
    // Le stesse in un'altra riga sono troppo poche per dirlo; con la stessa riga è proprio lei
    expect(riconosci([...segni('ABC', 7), 'riga..0'], [grafica('abc', segni('ABC', 7), { testo: 'Abc' })], 'titolo')).toBeNull();
    expect(riconosci(segni('ABC', 7), [grafica('abc', segni('ABC', 7))], 'titolo')?.id).toBe('abc');
    expect(riconosci([], [grafica('vuota', [])], 'titolo')).toBeNull();
  });

  it('guarda solo il ruolo chiesto', () => {
    const servizio = grafica('club', estate.segni, { ruolo: 'servizio' });
    expect(riconosci(estate.segni, [servizio], 'titolo')).toBeNull();
    expect(riconosci(estate.segni, [servizio], 'servizio')).toBe(servizio);
  });

  it('con un numero nel testo servono tutte le sagome', () => {
    const quaranta = grafica('40', segni('SCONTIFA4%'), { testo: 'Sconti fino al 40%' });
    expect(riconosci(segni('SCONTIFA5%'), [quaranta], 'titolo')).toBeNull();
    expect(riconosci(segni('SCONTIFA4%'), [quaranta], 'titolo')).toBe(quaranta);
    expect(riconosci(segni('SCONTIFA5%'), [{ ...quaranta, testo: 'Sconti' }], 'titolo')?.id).toBe('40');
  });

  it('una decorazione in comune fra due titoli non basta', () => {
    const fiocco = ['400.fiocco', '90.stella'];
    const natale = grafica('natale', [...fiocco, '9.n'], { testo: 'Natale' });
    const capodanno = grafica('capodanno', [...fiocco, ...segni('CAPOD')], { testo: 'Capodanno' });
    // La decorazione è quasi tutto il titolo, ma sta anche nell'altro
    const soloFiocco = grafica('fiocco', fiocco, { testo: 'Fiocco' });
    expect(riconosci([...fiocco, ...segni('XYZ')], [soloFiocco, natale, capodanno], 'titolo')).toBeNull();
    expect(riconosci(capodanno.segni, [soloFiocco, natale, capodanno], 'titolo')).toBe(capodanno);
    // Se i segni dati sono proprio i suoi, è lei
    expect(riconosci(fiocco, [soloFiocco, natale, capodanno], 'titolo')).toBe(soloFiocco);
  });

  it('lo stesso titolo salvato due volte si riconosce, e vince il primo', () => {
    const doppione = grafica('estate-2', estate.segni, { testo: 'Estate' });
    expect(riconosci(estate.segni, [estate, doppione], 'titolo')).toBe(estate);
    expect(riconosci([...estate.segni, '10.z'], [doppione, estate], 'titolo')).toBe(doppione);
  });

  it('fra due possibili vince quella con più segni in comune', () => {
    const corta = grafica('conviene', segni('CONVIE'), { testo: 'Conviene' });
    const lunga = grafica('conviene-ora', segni('CONVIER'), { testo: 'Conviene ora' });
    expect(riconosci([...lunga.segni, 'riga..0'], [corta, lunga], 'titolo')).toBe(lunga);
  });
});
