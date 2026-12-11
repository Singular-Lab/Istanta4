import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { LavorazioneType } from '../types';

interface RilavoraDialogProps {
    mutationRilavora: ReturnType<typeof useMutation>;
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    lavorazione: LavorazioneType;
}

const RilavoraDialog = ({ mutationRilavora, dialogOpen, setDialogOpen, lavorazione }: RilavoraDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Rilavora"
        icona="TriangleAlert"
        confirmVariant="danger"
        confirmLabel="Elimina e Rilavora"
        onConfirm={() => {
            setDialogOpen(false);
            mutationRilavora.mutate(lavorazione.guidId);
        }}
        description={
            <div className="flex flex-col gap-3">
                <Alert variant="soft-danger">
                    Stai per eliminare completamente la lavorazione corrente e crearne una nuova per:
                    <div className="mt-1 font-semibold">
                        {lavorazione.nomeArea} - {lavorazione.nomeCanale}
                    </div>
                </Alert>
                <p className="font-medium text-danger">
                    Questa azione eliminerà definitivamente tutti i file e i dati della lavorazione corrente.
                    Non sarà possibile recuperare i dati eliminati.
                </p>
            </div>
        }
    />
);

export default RilavoraDialog;
