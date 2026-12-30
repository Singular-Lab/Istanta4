import { FastifyRequest } from 'fastify';
import { AuthService, PRIVATE_SESSION_COOKIE_NAME } from './auth.service';

/*
 * La verifica dell'identità a ogni richiesta (checkIdentity e il controllo di accesso delle rotte
 * protette), che Fidelity e Istanta chiamano su ogni loro richiesta. Prima ogni verifica faceva
 * anche una DDL sync() sul database; le tabelle le crea synchronize all'avvio.
 */
describe('AuthService: verifica dell\'identità senza sync', () => {
    const ipPrima = process.env.PRIVATE_DASHBOARD_ALLOWED_IPS;

    const servizio = () => {
        const authModel = {
            findOne: jest.fn(async ({ where }: { where: { public_key?: string; private_key?: string } }) =>
                where.public_key === 'chiave-pubblica' || where.private_key === 'chiave-privata'
                    ? { origine: 'fidelity', email: 'utente@example.test', tipo_utente: 'Admin', meta_utente: [{ policy: 'tutto' }] }
                    : null,
            ),
            sync: jest.fn(),
        };
        const privateSessionModel = {
            findOne: jest.fn(async () => ({
                revoked_at: null,
                expires_at: new Date(Date.now() + 60 * 60 * 1000),
                user_agent: null,
                ip_address: null,
                last_seen_at: new Date(),
                meta: { profile: { origin: 'olimpo', username: 'dashboard', tipoUtente: 'Admin', userPolicy: [], autorizzato: true } },
                save: jest.fn(),
            })),
            update: jest.fn(async () => [0]),
            sync: jest.fn(),
        };
        return { auth: new AuthService(authModel as any, privateSessionModel as any), authModel, privateSessionModel };
    };

    const richiesta = (headers: Record<string, string>) => ({ method: 'GET', headers, ip: '127.0.0.1', socket: {} }) as unknown as FastifyRequest;

    beforeEach(() => {
        delete process.env.PRIVATE_DASHBOARD_ALLOWED_IPS;
    });

    afterEach(() => {
        if (ipPrima === undefined) delete process.env.PRIVATE_DASHBOARD_ALLOWED_IPS;
        else process.env.PRIVATE_DASHBOARD_ALLOWED_IPS = ipPrima;
    });

    it('riconosce il passaporto Bearer con una sola query, senza sync', async () => {
        const { auth, authModel } = servizio();

        const contesto = await auth.resolveAccessContext(richiesta({ authorization: 'Bearer chiave-pubblica' }));

        expect(contesto?.mode).toBe('bearer');
        expect(contesto?.profile).toEqual({ origin: 'fidelity', username: 'utente@example.test', tipoUtente: 'Admin', userPolicy: [{ policy: 'tutto' }], autorizzato: true });
        expect(authModel.findOne).toHaveBeenCalledTimes(1);
        expect(authModel.sync).not.toHaveBeenCalled();
    });

    it('un passaporto sconosciuto non dà accesso, sempre senza sync', async () => {
        const { auth, authModel } = servizio();

        expect(await auth.resolveAccessContext(richiesta({ authorization: 'Bearer sconosciuta' }))).toBeNull();
        expect(await auth.getIfAuthIsValidFromPrivateKey('chiave-privata')).toEqual(expect.objectContaining({ email: 'utente@example.test' }));
        expect(authModel.sync).not.toHaveBeenCalled();
    });

    it('riconosce la sessione della dashboard senza sync', async () => {
        const { auth, privateSessionModel } = servizio();

        const contesto = await auth.resolveAccessContext(richiesta({ cookie: `${PRIVATE_SESSION_COOKIE_NAME}=token-di-prova` }));

        expect(contesto?.mode).toBe('session');
        expect(privateSessionModel.findOne).toHaveBeenCalledTimes(1);
        expect(privateSessionModel.sync).not.toHaveBeenCalled();
    });
});

/*
 * L'indirizzo del client per la dashboard privata (spec dashboard-privata, "Indirizzo del client
 * dietro un proxy"): lista degli IP ammessi e limite dei tentativi di accesso. Prima valeva il primo
 * valore di X-Forwarded-For, che scrive il client.
 */
describe('AuthService: indirizzo del client della dashboard privata', () => {
    const ipPrima = process.env.PRIVATE_DASHBOARD_ALLOWED_IPS;
    const UFFICIO = '203.0.113.10';
    const PROXY = '172.18.0.5';

    const auth = () => new AuthService({} as any, {} as any);
    const richiesta = (ip: string, xForwardedFor?: string) =>
        ({ method: 'PUT', headers: xForwardedFor === undefined ? {} : { 'x-forwarded-for': xForwardedFor }, ip, socket: {} }) as unknown as FastifyRequest;

    beforeEach(() => {
        process.env.PRIVATE_DASHBOARD_ALLOWED_IPS = UFFICIO;
    });

    afterEach(() => {
        if (ipPrima === undefined) delete process.env.PRIVATE_DASHBOARD_ALLOWED_IPS;
        else process.env.PRIVATE_DASHBOARD_ALLOWED_IPS = ipPrima;
    });

    it('rifiuta un client da Internet che dichiara l\'IP dell\'ufficio, anche attraverso il proxy', () => {
        const servizio = auth();

        expect(servizio.isPrivateDashboardIpAllowed(richiesta('198.51.100.7', UFFICIO))).toBe(false);
        expect(servizio.isPrivateDashboardIpAllowed(richiesta(PROXY, `${UFFICIO}, 198.51.100.7`))).toBe(false);
        expect(servizio.getClientIp(richiesta(PROXY, `${UFFICIO}, 198.51.100.7`))).toBe('198.51.100.7');
    });

    it('ammette l\'ufficio che apre la dashboard attraverso il proxy', () => {
        const servizio = auth();

        expect(servizio.isPrivateDashboardIpAllowed(richiesta(PROXY, UFFICIO))).toBe(true);
        expect(servizio.getClientIp(richiesta(PROXY, UFFICIO))).toBe(UFFICIO);
    });

    it('cambiare X-Forwarded-For a ogni tentativo non azzera il limite dei tentativi di accesso', () => {
        const servizio = auth();
        const tentativo = (n: number) => servizio.getClientIp(richiesta(PROXY, `10.9.9.${n}, 198.51.100.7`));

        for (let n = 1; n <= 5; n++) {
            expect(servizio.isDashboardLoginAllowed(tentativo(n)).allowed).toBe(true);
            servizio.registerDashboardLoginFailure(tentativo(n));
        }

        const sesto = servizio.isDashboardLoginAllowed(tentativo(6));
        expect(sesto.allowed).toBe(false);
        expect(sesto.retryAfterSeconds).toBeGreaterThan(0);
    });

    it('senza X-Forwarded-For vale l\'indirizzo della connessione', () => {
        expect(auth().getClientIp(richiesta('198.51.100.7'))).toBe('198.51.100.7');
        expect(auth().getClientIp(richiesta('::ffff:198.51.100.7'))).toBe('198.51.100.7');
    });
});

describe('AuthService: rotte pubbliche', () => {
    const auth = () => new AuthService({} as any, {} as any);

    it('le due letture della veste sono pubbliche, come le altre letture per GUID', () => {
        expect(auth().isPublicRoute('/olimpo/veste/elementiPagina?id=1&page=1')).toBe(true);
        expect(auth().isPublicRoute('/olimpo/veste/estrattoPagina?id=1&page=1&elementi=1&larghezza=600')).toBe(true);
        expect(auth().isPublicRoute('/olimpo/materiali/getMaterialePDF?id=1')).toBe(true);
    });

    it('l\'elenco è chiuso: un percorso simile chiede le credenziali', () => {
        for (const percorso of ['/olimpo/veste', '/olimpo/veste/', '/olimpo/veste/altro', '/olimpo/veste/elementiPagina/altro', '/olimpo/materiali/uploadMateriale']) {
            expect(auth().isPublicRoute(percorso)).toBe(false);
        }
    });
});
