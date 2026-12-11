import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { FileItemKit } from '../../../../lib/types';
import { LavorazioneType } from '../types';

interface RiportaInLavorazioneDialogProps {
    mutationRiportaInLavorazione: ReturnType<typeof useMutation>;
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    filesAccepted: FileItemKit[];
    filesRejected: FileItemKit[];
    lavorazione: LavorazioneType;
}

const RiportaInLavorazioneDialog = ({ mutationRiportaInLavorazione, dialogOpen, setDialogOpen, filesAccepted, filesRejected, lavorazione }: RiportaInLavorazioneDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Riporta in lavorazione"
        subtitle="Esito della revisione"
        icona="FileCheck"
        confirmVariant="primary"
        confirmLabel="Riporta"
        onConfirm={() => {
            setDialogOpen(false);
            mutationRiportaInLavorazione.mutate(lavorazione?.guidId);
        }}
        description={
            <Alert variant="soft-info">
                Stai per riportare la lavorazione in fase di lavorazione con {filesRejected.length} file da rifiutare e {filesAccepted.length} file da accettare.
            </Alert>
        }
    />
);

export default RiportaInLavorazioneDialog;
