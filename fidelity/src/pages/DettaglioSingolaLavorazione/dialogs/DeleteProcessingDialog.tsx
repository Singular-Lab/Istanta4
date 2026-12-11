import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { LavorazioneType } from '../types';

interface DeleteProcessingDialogProps {
    mutationEliminaLavorazione: ReturnType<typeof useMutation>;
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    lavorazione: LavorazioneType;
}

const DeleteProcessingDialog = ({ mutationEliminaLavorazione, dialogOpen, setDialogOpen, lavorazione }: DeleteProcessingDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Elimina lavorazione da promo"
        icona="Trash2"
        confirmVariant="danger"
        confirmLabel={mutationEliminaLavorazione.isPending ? 'Eliminazione...' : 'Elimina'}
        loading={mutationEliminaLavorazione.isPending}
        onConfirm={() => {
            setDialogOpen(false);
            mutationEliminaLavorazione.mutate(lavorazione.guidId);
        }}
        description={
            <div className="flex flex-col gap-3">
                <Alert variant="soft-danger">
                    Stai per eliminare la lavorazione da promo per:
                    <div className="mt-1 font-semibold">
                        {lavorazione.nomeArea} - {lavorazione.nomeCanale}
                    </div>
                </Alert>
                <p>Questa azione non può essere annullata una volta confermata.</p>
                <p className="text-xs text-slate-500">
                    Questo kit non verrà eliminato definitivamente, ma verrà messo in stato di eliminazione.
                    Se si intende eliminarlo definitivamente, cliccare &quot;Rilavora&quot;.
                </p>
            </div>
        }
    />
);

export default DeleteProcessingDialog;
