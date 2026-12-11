import { VARIABILE_RETI_INTERNE, eReteInterna, indirizzoDelClient, normalizzaIp } from './rete-interna';

/*
 * L'indirizzo del client dietro un proxy (spec olimpo/dashboard-privata, "Indirizzo del client dietro
 * un proxy"): X-Forwarded-For vale solo se la connessione arriva dalla rete interna, letta da destra.
 */
describe('rete interna e indirizzo del client', () => {
    const retiPrima = process.env[VARIABILE_RETI_INTERNE];

    beforeEach(() => {
        delete process.env[VARIABILE_RETI_INTERNE];
    });

    afterEach(() => {
        if (retiPrima === undefined) delete process.env[VARIABILE_RETI_INTERNE];
        else process.env[VARIABILE_RETI_INTERNE] = retiPrima;
        jest.restoreAllMocks();
    });

    it.each([
        ['203.0.113.10', '203.0.113.10'],
        [' 203.0.113.10 ', '203.0.113.10'],
        ['::ffff:192.168.1.5', '192.168.1.5'],
        ['203.0.113.10:51234', '203.0.113.10'],
        ['[2001:DB8::1]:443', '2001:db8::1'],
        ['::1', '::1'],
    ])('normalizza %p in %p', (valore, atteso) => {
        expect(normalizzaIp(valore)).toBe(atteso);
    });

    it.each(['', 'unknown', '999.1.1.1', 'ufficio', undefined, 42])('%p non è un indirizzo', (valore) => {
        expect(normalizzaIp(valore)).toBeNull();
    });

    it.each(['127.0.0.1', '10.4.5.6', '172.18.0.5', '192.168.1.183', '::1', 'fd12::3', '::ffff:172.17.0.1'])(
        '%p è nella rete interna predefinita',
        (ip) => {
            expect(eReteInterna(ip)).toBe(true);
        },
    );

    it.each(['203.0.113.10', '172.32.0.1', '8.8.8.8', '2001:db8::1', 'non-un-ip'])('%p non è nella rete interna', (ip) => {
        expect(eReteInterna(ip)).toBe(false);
    });

    it('OLIMPO_RETI_INTERNE aggiunge indirizzi e reti e ignora le voci non valide, dicendolo nel log', () => {
        const avvisi = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        process.env[VARIABILE_RETI_INTERNE] = '198.51.100.2, 203.0.113.0/28, proxy-coopfi, 203.0.113.64/40';

        expect(eReteInterna('198.51.100.2')).toBe(true);
        expect(eReteInterna('198.51.100.3')).toBe(false);
        expect(eReteInterna('203.0.113.14')).toBe(true);
        expect(eReteInterna('203.0.113.16')).toBe(false);
        expect(avvisi).toHaveBeenCalledTimes(2);
    });

    it('da Internet vale l\'indirizzo della connessione, qualunque X-Forwarded-For dichiari', () => {
        expect(indirizzoDelClient('198.51.100.7', '203.0.113.10')).toBe('198.51.100.7');
        expect(indirizzoDelClient('198.51.100.7', '10.0.0.1, 192.168.1.5')).toBe('198.51.100.7');
    });

    it('dietro il proxy interno vale l\'ultimo indirizzo esterno, non quelli scritti dal client in testa', () => {
        // nginx aggiunge in fondo l'indirizzo vero ($proxy_add_x_forwarded_for)
        expect(indirizzoDelClient('172.18.0.5', '203.0.113.10, 198.51.100.7')).toBe('198.51.100.7');
        expect(indirizzoDelClient('172.18.0.5', '198.51.100.7')).toBe('198.51.100.7');
    });

    it('con due proxy interni salta i proxy e trova il client', () => {
        expect(indirizzoDelClient('127.0.0.1', '1.2.3.4, 203.0.113.10, 10.0.0.4')).toBe('203.0.113.10');
        expect(indirizzoDelClient('127.0.0.1', ['1.2.3.4', '203.0.113.10, 10.0.0.4'])).toBe('203.0.113.10');
    });

    it('se l\'intestazione ha solo indirizzi interni vale l\'ultimo', () => {
        expect(indirizzoDelClient('172.18.0.5', '192.168.1.50, 172.18.0.2')).toBe('172.18.0.2');
    });

    it('senza intestazione, o con un valore non valido in fondo, vale la connessione', () => {
        expect(indirizzoDelClient('172.18.0.5', undefined)).toBe('172.18.0.5');
        expect(indirizzoDelClient('172.18.0.5', '  ')).toBe('172.18.0.5');
        expect(indirizzoDelClient('172.18.0.5', '203.0.113.10, unknown')).toBe('172.18.0.5');
    });

    it('un valore non valido a metà ferma la lettura: conta solo ciò che hanno scritto i proxy', () => {
        expect(indirizzoDelClient('172.18.0.5', '203.0.113.10, ufficio, 10.0.0.4')).toBe('10.0.0.4');
    });

    it('un proxy pubblico in OLIMPO_RETI_INTERNE fa valere l\'intestazione che inoltra', () => {
        expect(indirizzoDelClient('198.51.100.2', '203.0.113.10')).toBe('198.51.100.2');

        process.env[VARIABILE_RETI_INTERNE] = '198.51.100.2';

        expect(indirizzoDelClient('198.51.100.2', '203.0.113.10')).toBe('203.0.113.10');
    });

    it('senza indirizzo della connessione non c\'è un client', () => {
        expect(indirizzoDelClient(undefined, '203.0.113.10')).toBeNull();
    });
});
