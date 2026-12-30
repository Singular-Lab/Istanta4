import { isDisegno, larghezza, pezziDi, raggruppa, segniDi, superficie, type Gruppo, type Pezzo } from './area';
import { bastano, sagomeDi } from './riconosci';
import { QUOTA_RICONOSCIMENTO, type ElementiPagina } from './tipi';

/** Un gruppo con più pezzi è una decorazione o un testo lungo. */
export const PEZZI_DI_UNA_SCRITTA = 60;

/*
 * Cercare un'insegna vuol dire provare a sovrapporla in ogni pagina, e il processo che lo fa risponde anche ad altri:
 * questi limiti tengono il lavoro piccolo anche con una pagina piena di decorazioni. Un logo vero ha al massimo 18 pezzi.
 */
const PEZZI_DI_UN_INSEGNA = 30;
const GRUPPI_IN_COPERTINA = 6;
/** Con quanti pezzi si prova, e in quanti posti ognuno: una sagoma ripetuta di più è un motivo. */
const PROVE = 6;
const POSTI_PER_PROVA = 8;

/** Un'insegna sta almeno in questa parte delle pagine: in meno sono sagome che si somigliano per caso. */
const PAGINE_CON_INSEGNA = 0.25;

/** Se un gruppo ha abbastanza sagome per ritrovarlo in un'altra pagina. */
export const isRiconoscibile = (pezzi: readonly Pezzo[]): boolean => bastano(sagomeDi(segniDi(pezzi)));

/** Forse la stessa sagoma: più piccola, o capovolta, cambia segno ma ha gli stessi tratti, o quasi. */
const siSomigliano = ({ elemento: a }: Pezzo, { elemento: b }: Pezzo): boolean =>
  a.tipo === b.tipo && Math.abs(a.tratti - b.tratti) <= Math.max(1, b.tratti * 0.03);

/** Della stessa misura il segno non cambia: un 6 e un 9 hanno gli stessi tratti, ma non sono la stessa sagoma. */
const isUnAltra = (a: Pezzo, b: Pezzo, scala: number, verso: 1 | -1): boolean =>
  verso === 1 && Math.abs(scala - 1) < 0.01 && a.elemento.segno !== b.elemento.segno;

const centro = ({ area }: Pezzo): [number, number] => [(area.x0 + area.x1) / 2, (area.y0 + area.y1) / 2];

/**
 * I pezzi del gruppo che stanno dove li ha l'insegna, messa in modo che `suo` cada su `pezzo`: più piccola, più
 * grande o, con il verso negativo, capovolta. Nessuno se sono meno di `minimo`, o se al posto di una sua sagoma ce
 * n'è un'altra: "Sconti del 50%" non è "Sconti del 40%". Un logo può invece avere le lettere unite in una sagoma
 * sola, molto più larga.
 */
const alLoroPosto = (gruppo: Gruppo, insegna: Gruppo, [pezzo, suo]: readonly [Pezzo, Pezzo], verso: 1 | -1, minimo: number): Pezzo[] => {
  const scala = larghezza(pezzo.area) / larghezza(suo.area);
  const scarto = 1 + larghezza(insegna.area) * scala * 0.02;
  const [[x, y], [suoX, suoY]] = [centro(pezzo), centro(suo)];
  const trovati = new Set<Pezzo>();
  let possibili = insegna.pezzi.length;
  for (const candidato of insegna.pezzi) {
    const [candidatoX, candidatoY] = centro(candidato);
    const [quiX, quiY] = [x + (candidatoX - suoX) * scala * verso, y + (candidatoY - suoY) * scala * verso];
    let uguali = 0;
    let unAltra = false;
    for (const altro of gruppo.pezzi) {
      if (Math.abs((altro.area.x0 + altro.area.x1) / 2 - quiX) >= scarto || Math.abs((altro.area.y0 + altro.area.y1) / 2 - quiY) >= scarto) continue;
      const quanto = larghezza(altro.area) / (larghezza(candidato.area) * scala);
      if (Math.abs(quanto - 1) < 0.25 && siSomigliano(altro, candidato) && !isUnAltra(altro, candidato, scala, verso)) {
        trovati.add(altro);
        uguali += 1;
      } else if (quanto > 1 / 3 && quanto < 3) unAltra = true;
    }
    if (uguali > 0) continue;
    possibili -= 1;
    // Al posto di una sagoma ce ne possono essere due, con il suo contorno
    if (unAltra || possibili * 2 < minimo) return [];
  }
  return trovati.size >= minimo ? Array.from(trovati) : [];
};

/** Le coppie di pezzi simili da cui provare a sovrapporre due gruppi: prima le sagome che si confondono con meno altre. */
const coppieDaProvare = (minore: Gruppo, maggiore: Gruppo): Array<[Pezzo, Pezzo]> =>
  minore.pezzi
    .map(pezzo => ({ pezzo, simili: maggiore.pezzi.filter(altro => siSomigliano(altro, pezzo)) }))
    .filter(({ simili }) => simili.length > 0 && simili.length <= POSTI_PER_PROVA)
    .sort((a, b) => a.simili.length - b.simili.length || b.pezzo.elemento.tratti - a.pezzo.elemento.tratti)
    .slice(0, PROVE)
    .reduce<Array<[Pezzo, Pezzo]>>((coppie, { pezzo, simili }) => coppie.concat(simili.map((altro): [Pezzo, Pezzo] => [pezzo, altro])), []);

/**
 * I pezzi del gruppo che sono l'insegna: quelli al loro posto, se sono quasi tutta l'insegna, o tutto il gruppo, se
 * lo sono quasi tutto. Le stesse lettere in un'altra parola cadono altrove: "Buon Natale" ha la "o" di un logo, ma
 * non è il logo, e non perde né quella né le altre.
 */
const pezziDellInsegna = (gruppo: Gruppo, insegna: Gruppo): Pezzo[] => {
  const isPiuPiccolo = gruppo.pezzi.length < insegna.pezzi.length;
  const minimo = Math.min(gruppo.pezzi.length, insegna.pezzi.length) * QUOTA_RICONOSCIMENTO;
  const coppie = isPiuPiccolo
    ? coppieDaProvare(gruppo, insegna)
    : coppieDaProvare(insegna, gruppo).map(([suo, pezzo]): [Pezzo, Pezzo] => [pezzo, suo]);
  for (const coppia of coppie) {
    for (const verso of [1, -1] as const) {
      const trovati = alLoroPosto(gruppo, insegna, coppia, verso, minimo);
      if (trovati.length === 0 || !isRiconoscibile(trovati)) continue;
      if (trovati.length >= gruppo.pezzi.length * QUOTA_RICONOSCIMENTO) return gruppo.pezzi;
      // Anche un contorno o una sagoma cambiata: chi impagina disegna un oggetto tutto di seguito
      const posti = trovati.map(({ posto }) => posto);
      const [primo, ultimo] = [Math.min(...posti), Math.max(...posti)];
      // Un logo in mezzo a una frase ne fa parte: tolto, lascerebbe un buco
      if (gruppo.da < primo && gruppo.a > ultimo) return [];
      return gruppo.pezzi.filter(({ posto }) => posto >= primo && posto <= ultimo);
    }
  }
  return [];
};

const gruppiDi = (disegni: readonly Pezzo[], pagina: number): Gruppo[] =>
  raggruppa(disegni, pagina * 0.018, 4).filter(({ pezzi }) => pezzi.length <= PEZZI_DI_UNA_SCRITTA && isRiconoscibile(pezzi));

/** Ciò che in copertina può essere l'insegna: i gruppi più grandi fra quelli che cominciano sopra il posto del titolo. */
export const insegneInCopertina = (copertina: ElementiPagina): Gruppo[] =>
  gruppiDi(pezziDi(copertina).filter(pezzo => isDisegno(pezzo, copertina)), copertina.larghezza)
    .filter(({ area, pezzi }) => area.y0 < copertina.altezza * 0.1 && pezzi.length <= PEZZI_DI_UN_INSEGNA)
    .sort((a, b) => superficie(b.area) - superficie(a.area))
    .slice(0, GRUPPI_IN_COPERTINA);

/**
 * Le fasce in cima alle pagine, larghe `pagina`, senza l'insegna. È una sola: la scritta della copertina che sta in più
 * pagine. Anche il nome di un reparto può stare in cima alla copertina, ma sta in poche pagine; e in un volantino
 * senza insegna si riconosce perché sta da solo, e nelle altre pagine c'è un altro nome.
 */
export const senzaInsegna = (fasce: readonly Pezzo[][], inCopertina: readonly Gruppo[], pagina: number): Pezzo[][] => {
  const perPagina = fasce.map(fascia => gruppiDi(fascia, pagina));
  const trovate = inCopertina
    .map((insegna) => {
      const suoi = perPagina.map(gruppi => gruppi.map(gruppo => pezziDellInsegna(gruppo, insegna)));
      const conInsegna = perPagina.filter((_, i) => suoi[i].some(pezzi => pezzi.length > 0));
      return { suoi, quante: conInsegna.length, isSola: conInsegna.every(gruppi => gruppi.length === 1) };
    })
    .sort((a, b) => b.quante - a.quante);
  const [insegna] = trovate;
  const conScritte = perPagina.filter(gruppi => gruppi.length > 0).length;
  if (!insegna || insegna.quante < fasce.length * PAGINE_CON_INSEGNA || (insegna.isSola && insegna.quante < conScritte)) return fasce.slice();
  return fasce.map((fascia, i) => {
    const tolti = new Set(insegna.suoi[i].reduce<Pezzo[]>((tutti, pezzi) => tutti.concat(pezzi), []));
    return fascia.filter(pezzo => !tolti.has(pezzo));
  });
};
