import { BlockList, isIP } from 'net';

/*
 * L'indirizzo di chi si collega, anche dietro un proxy (spec olimpo/dashboard-privata, "Indirizzo del
 * client dietro un proxy"). X-Forwarded-For lo scrive anche il client: i primi valori li sceglie lui,
 * solo quelli aggiunti in fondo dai proxy della rete interna sono affidabili. Per questo
 * l'intestazione vale solo quando la connessione arriva dalla rete interna, e si legge da destra.
 */

/** Reti interne in più, separate da virgole: indirizzi o reti CIDR (es. un proxy con IP pubblico). */
export const VARIABILE_RETI_INTERNE = 'OLIMPO_RETI_INTERNE';

/** Loopback e reti private: i proxy e i servizi della suite stanno qui (Docker, LAN). */
const RETI_PREDEFINITE: ReadonlyArray<readonly [string, number, 'ipv4' | 'ipv6']> = [
    ['127.0.0.0', 8, 'ipv4'],
    ['10.0.0.0', 8, 'ipv4'],
    ['172.16.0.0', 12, 'ipv4'],
    ['192.168.0.0', 16, 'ipv4'],
    ['::1', 128, 'ipv6'],
    ['fc00::', 7, 'ipv6'],
];

const tipoDi = (ip: string): 'ipv4' | 'ipv6' => (isIP(ip) === 4 ? 'ipv4' : 'ipv6');

/**
 * L'indirizzo scritto in forma unica (minuscole, IPv4 senza il prefisso ::ffff:, senza porta né
 * parentesi quadre), oppure null se il valore non è un indirizzo IP.
 */
export function normalizzaIp(valore: unknown): string | null {
    if (typeof valore !== 'string') return null;
    let testo = valore.trim().toLowerCase();
    if (testo.startsWith('[')) {
        const chiusa = testo.indexOf(']');
        testo = chiusa > 0 ? testo.slice(1, chiusa) : testo;
    } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(testo)) {
        testo = testo.slice(0, testo.lastIndexOf(':'));
    }
    if (testo.startsWith('::ffff:') && isIP(testo.slice(7)) === 4) {
        testo = testo.slice(7);
    }
    return isIP(testo) ? testo : null;
}

let reteLetta: { sorgente: string; lista: BlockList } | null = null;

/** Le reti interne: quelle predefinite più quelle di OLIMPO_RETI_INTERNE, rilette se la variabile cambia. */
function retiInterne(): BlockList {
    const sorgente = process.env[VARIABILE_RETI_INTERNE] ?? '';
    if (reteLetta?.sorgente === sorgente) return reteLetta.lista;

    const lista = new BlockList();
    for (const [rete, prefisso, tipo] of RETI_PREDEFINITE) lista.addSubnet(rete, prefisso, tipo);
    for (const voce of sorgente.split(',').map((v) => v.trim()).filter(Boolean)) {
        const [indirizzo, prefissoTesto, ...resto] = voce.split('/');
        const ip = normalizzaIp(indirizzo);
        const prefisso = prefissoTesto === undefined ? undefined : Number(prefissoTesto);
        const massimo = ip && tipoDi(ip) === 'ipv4' ? 32 : 128;
        if (!ip || resto.length > 0 || (prefisso !== undefined && (!Number.isInteger(prefisso) || prefisso < 0 || prefisso > massimo))) {
            console.warn(`${VARIABILE_RETI_INTERNE}: voce ignorata, non è un indirizzo o una rete: ${voce}`);
            continue;
        }
        if (prefisso === undefined) lista.addAddress(ip, tipoDi(ip));
        else lista.addSubnet(ip, prefisso, tipoDi(ip));
    }
    reteLetta = { sorgente, lista };
    return lista;
}

/** Vero se l'indirizzo appartiene alla rete interna configurata. */
export function eReteInterna(indirizzo: unknown): boolean {
    const ip = normalizzaIp(indirizzo);
    return ip !== null && retiInterne().check(ip, tipoDi(ip));
}

/**
 * L'indirizzo del client. Una connessione da fuori della rete interna vale per sé: la sua
 * X-Forwarded-For è tutta scritta dal client. Una connessione dalla rete interna arriva da un proxy:
 * vale l'ultimo indirizzo dell'intestazione fuori dalla rete interna, o l'ultimo dell'intestazione
 * se sono tutti interni. La lettura da destra si ferma al primo valore che non è un indirizzo: da
 * lì in poi l'intestazione non è più quella scritta dai proxy.
 */
export function indirizzoDelClient(indirizzoConnessione: unknown, xForwardedFor: unknown): string | null {
    const connessione = normalizzaIp(indirizzoConnessione);
    if (!connessione || !eReteInterna(connessione)) return connessione;

    const intestazione = Array.isArray(xForwardedFor) ? xForwardedFor.join(',') : xForwardedFor;
    if (typeof intestazione !== 'string' || !intestazione.trim()) return connessione;

    const voci = intestazione.split(',');
    let ultimo: string | null = null;
    for (let i = voci.length - 1; i >= 0; i--) {
        const ip = normalizzaIp(voci[i]);
        if (!ip) break;
        ultimo ??= ip;
        if (!eReteInterna(ip)) return ip;
    }
    return ultimo ?? connessione;
}
