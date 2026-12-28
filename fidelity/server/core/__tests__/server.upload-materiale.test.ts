import express from 'express';
import multer from 'multer';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileManagementController } from '../controllers/FileManagementController';
import type { IFileManagementService } from '../interfaces/IFileManagementService';
import { ExternalApiError } from '../../../lib/errors';

const testState = vi.hoisted(() => ({
    uploadError: undefined as Error | undefined
}));

vi.mock('../config/multerConfig', () => {
    const single = vi.fn(() => {
        return (req: any, _res: any, next: any) => {
            console.log('📁 Multer eseguito');

            if (testState.uploadError) {
                console.log('❌ Errore multer:', testState.uploadError);
                return next(testState.uploadError);
            }

            req.file = {
                fieldname: 'file',
                originalname: 'materiale.pdf',
                encoding: '7bit',
                mimetype: 'application/pdf',
                size: 123,
                destination: '/tmp',
                filename: 'materiale.pdf',
                path: '/tmp/materiale.pdf',
                buffer: Buffer.from('fake-file')
            };

            console.log('✅ File aggiunto:', req.file);

            return next();
        };
    });

    const array = vi.fn(() => (_req: any, _res: any, next: any) => next());

    const uploader = { single, array };

    return {
        uploadMaterialiPubblicazioni: uploader,
        uploadOlimpoImages: uploader,
        uploadTracciati: uploader,
        uploadZipMemory: uploader
    };
});

vi.mock('../middleware/authMiddleware', () => ({
    authMiddleware: (_req: any, _res: any, next: any) => next(),
    integrationAuthMiddleware: (_req: any, _res: any, next: any) => next()
}));

vi.mock('../middleware/permissionGuard', () => ({
    permissionGuard: () => (_req: any, _res: any, next: any) => next()
}));

vi.mock('../logger', () => ({
    log: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn()
    }
}));

describe('POST /api/invioMaterialeAdFP', () => {
    const fileManagementServiceMock: Pick<IFileManagementService, 'invioMaterialeAdFP'> = {
        invioMaterialeAdFP: vi.fn((...args) => {
            console.log('📦 Service chiamato con:', args);
            return Promise.resolve();
        })
    };

    const createApp = () => {
        const app = express();
        app.use(express.json());

        const controller = new FileManagementController(fileManagementServiceMock as IFileManagementService);
        controller.registerRoutes(app);

        return app;
    };

    beforeEach(() => {
        testState.uploadError = undefined;
        vi.clearAllMocks();
    });

    it('risponde 200 e invoca il service con i parametri corretti', async () => {
        const app = createApp();

        const payload = {
            guidKitRuntime: 'kit-123',
            tipoExport: 'PDF',
            nomeFile: 'materiale.pdf',
            meta: { lingua: 'it' }
        };

        console.log('➡️ Request payload:', payload);

        const res = await request(app)
            .post('/api/invioMaterialeAdFP')
            .send(payload);

        console.log('⬅️ Status:', res.status);
        console.log('⬅️ Body:', res.body);

        expect(res.status).toBe(200);
    });

    it('risponde 400 se multer genera un MulterError', async () => {
        const app = createApp();
        testState.uploadError = new multer.MulterError('LIMIT_FILE_SIZE');

        const res = await request(app)
            .post('/api/invioMaterialeAdFP')
            .send({
                guidKitRuntime: 'kit-123',
                tipoExport: 'PDF',
                nomeFile: 'materiale.pdf',
                meta: {}
            });

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
        expect(res.body.error).toBe('LIMIT_FILE_SIZE');
        expect(fileManagementServiceMock.invioMaterialeAdFP).not.toHaveBeenCalled();
    });

    it('risponde 500 se il service solleva un errore', async () => {
        const app = createApp();
        (fileManagementServiceMock.invioMaterialeAdFP as any).mockRejectedValueOnce(new Error('boom'));

        const res = await request(app)
            .post('/api/invioMaterialeAdFP')
            .send({
                guidKitRuntime: 'kit-123',
                tipoExport: 'PDF',
                nomeFile: 'materiale.pdf',
                meta: {}
            });

        expect(res.status).toBe(500);
        expect(res.body).toMatchObject({
            message: 'Si è verificato un errore imprevisto',
            httpStatus: 500
        });
    });

    // TASK-d0adc1d8: per l'export Correggo la risposta del servizio torna al chiamante (Istanta) com'e'
    const correggo = { guidKitRuntime: 'kit-123', tipoExport: 'CORREGGO', nomeFile: 'materiale.pdf', meta: {} };

    it('senza risposta del servizio il corpo resta { success: true }, come prima', async () => {
        vi.mocked(fileManagementServiceMock.invioMaterialeAdFP).mockResolvedValueOnce({ esito: true, error: '', content: {} });

        const res = await request(createApp()).post('/api/invioMaterialeAdFP').send(correggo);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true });
    });

    it('con la risposta del servizio Correggo il corpo la porta intera accanto a success', async () => {
        const rispostaServizio = { result: 'ok', errorDetails: '', error_detail: '', volantino: { id: 42 } };
        vi.mocked(fileManagementServiceMock.invioMaterialeAdFP).mockResolvedValueOnce({ esito: true, error: '', content: {}, rispostaServizio });

        const res = await request(createApp()).post('/api/invioMaterialeAdFP').send(correggo);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, rispostaServizio });
    });

    it('con Correggo che rifiuta: 502 con il messaggio e la risposta del servizio nei details', async () => {
        const rispostaServizio = { result: 'error', errorDetails: 'volantino bloccato', error_detail: 'volantino bloccato' };
        vi.mocked(fileManagementServiceMock.invioMaterialeAdFP).mockRejectedValueOnce(new ExternalApiError({
            message: 'Correggo: volantino bloccato',
            service: 'CORREGGO',
            endpoint: '/UploadVolFromFP.ashx',
            statusCode: 200,
            details: { rispostaServizio },
        }));

        const res = await request(createApp()).post('/api/invioMaterialeAdFP').send(correggo);

        expect(res.status).toBe(502);
        expect(res.body.message).toBe('Correggo: volantino bloccato');
        expect(res.body.details.rispostaServizio).toEqual(rispostaServizio);
    });

    // TASK-2a519749: propagazione e pilota atteso arrivano al service solo se Istanta li manda
    it('passa propagazione e guidPilotaAtteso al service come opzioni del kit maschera', async () => {
        const res = await request(createApp())
            .post('/api/invioMaterialeAdFP')
            .send({ ...correggo, guidKitRuntime: 'km-1', propagazione: 'pilota', guidPilotaAtteso: 'r1' });

        expect(res.status).toBe(200);
        const args = vi.mocked(fileManagementServiceMock.invioMaterialeAdFP).mock.calls[0];
        expect(args[0]).toBe('km-1');
        expect(args[6]).toEqual({ propagazione: 'pilota', guidPilotaAtteso: 'r1' });
    });

    it('senza i campi del kit maschera le opzioni restano vuote, senza chiavi undefined', async () => {
        await request(createApp()).post('/api/invioMaterialeAdFP').send(correggo);

        const args = vi.mocked(fileManagementServiceMock.invioMaterialeAdFP).mock.calls[0];
        expect(args[6]).toEqual({});
        expect(Object.keys(args[6] as object)).toEqual([]);
    });
});
