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
