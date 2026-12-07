import { MaterialiService } from './materiali.service';

/*
 * Le letture dei materiali e dei video a ogni richiesta (getThumbnailMaterialePdfs, getMaterialePDF,
 * getVideoOnDemand...). Prima ognuna faceva anche una DDL sync() sul database; le tabelle le crea
 * synchronize all'avvio.
 */
describe('MaterialiService: letture senza sync', () => {
    const modello = (righe: Array<{ id: string; md5: string }>) => ({
        findOne: jest.fn(async ({ where }: { where: { id?: string; md5?: string } }) =>
            righe.find((r) => r.id === where.id || r.md5 === where.md5) ?? null,
        ),
        findAll: jest.fn(async () => righe),
        create: jest.fn(async (dati: object) => ({ id: 'nuovo', ...dati })),
        sync: jest.fn(),
    });

    const servizio = () => {
        const materialiModel = modello([{ id: 'm1', md5: 'aaa' }]);
        const videoModel = modello([{ id: 'v1', md5: 'bbb' }]);
        return { servizio: new MaterialiService(materialiModel as any, videoModel as any, {} as any), materialiModel, videoModel };
    };

    it('legge materiali e video con le sole query, senza sync', async () => {
        const { servizio: materiali, materialiModel, videoModel } = servizio();

        expect(await materiali.getMaterialeFromId('m1')).toEqual({ id: 'm1', md5: 'aaa' });
        expect(await materiali.getMaterialeFromId('manca')).toBeNull();
        expect(await materiali.checkFileMaterialeExistFromMD5('aaa')).toEqual({ id: 'm1', md5: 'aaa' });
        expect(await materiali.getAllMateriali()).toHaveLength(1);
        expect(await materiali.getAllMaterliFromIds(['m1'])).toHaveLength(1);
        expect(await materiali.getVideoFromGuidId('v1')).toEqual({ id: 'v1', md5: 'bbb' });
        expect(await materiali.checkFileVideoExistFromMD5('bbb')).toEqual({ id: 'v1', md5: 'bbb' });

        expect(materialiModel.sync).not.toHaveBeenCalled();
        expect(videoModel.sync).not.toHaveBeenCalled();
    });

    it('crea i record senza sync', async () => {
        const { servizio: materiali, materialiModel, videoModel } = servizio();

        expect(await materiali.creaMaterialeRecord({ toJSON: () => ({ id: 'm2' }) } as any)).toEqual({ created: true, error: '' });
        expect(await materiali.creaVideoRecord({ id: 'v2' } as any)).toEqual({ created: true, error: '', file: 'v2' });

        expect(materialiModel.sync).not.toHaveBeenCalled();
        expect(videoModel.sync).not.toHaveBeenCalled();
    });
});
