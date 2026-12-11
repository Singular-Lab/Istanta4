import Badge from '@/components/Base/Badge';
import Button from '@/components/Base/Button';
import ElencoDati from '@/components/Base/ElencoDati';
import { Menu } from '@/components/Base/Headless';
import IconButton from '@/components/Base/IconButton';
import Lucide from '@/components/Base/Lucide';
import TestoTroncato from '@/components/Base/TestoTroncato';
import { TestoVuoto } from '@/components/EmptyState';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import React from 'react';
import { TIPO_KIT_DESIGN } from '../../../../lib/enums';
import { TemplateData } from './types';

interface TemplateCardProps {
  template: TemplateData;
  isSelected: boolean;
  onSelect: (template: TemplateData) => void;
  onDelete: (guidId: string) => void;
  onNavigateDetails: (guidId: string) => void;
}

const cardVariants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.96, y: -8 },
};

export default function TemplateCard({
  template,
  isSelected,
  onSelect,
  onDelete,
  onNavigateDetails,
}: TemplateCardProps) {
  const isManuale = template.tipo === TIPO_KIT_DESIGN.MANUALE;

  return (
    <motion.div
      layout
      key={template.guidId}
      variants={cardVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ duration: 0.2 }}
      onClick={() => onSelect(template)}
      className={clsx(
        'relative flex flex-col rounded-card cursor-pointer transition-colors duration-200 select-none',
        isSelected
          ? 'border-2 border-primary bg-primary/5'
          : 'border border-slate-200 bg-white hover:border-slate-300'
      )}
    >
      {/* Selected indicator */}
      {isSelected && (
        <div className="absolute top-3 right-12 w-2 h-2 rounded-full bg-primary" />
      )}

      {/* Header */}
      <div className="flex justify-between items-start p-5 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={clsx(
              'w-10 h-10 rounded-control flex items-center justify-center shrink-0',
              isSelected ? 'bg-primary/15' : 'bg-slate-100'
            )}
          >
            <Lucide
              icon={isManuale ? 'FolderOpen' : 'Zap'}
              aria-hidden="true"
              className={clsx('w-5 h-5', isSelected ? 'text-primary' : 'text-slate-500')}
            />
          </div>
          <div className="min-w-0">
            <TestoTroncato
              testo={template.titolo}
              className={clsx(
                'font-semibold text-sm leading-tight',
                isSelected ? 'text-primary' : 'text-slate-800'
              )}
            />
            <TestoTroncato testo={template.codiceFormato} className="text-xs text-slate-400 mt-0.5 font-mono" />
          </div>
        </div>

        {/* Azioni del template */}
        <Menu className="shrink-0">
          <Menu.Button
            as={IconButton}
            icona="EllipsisVertical"
            etichetta={`Azioni template ${template.titolo}`}
            misura="sm"
            suggerimento={false}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          />
          <Menu.Items className="w-44">
            <Menu.Item
              onClick={(e: React.MouseEvent) => {
                e.stopPropagation();
                onNavigateDetails(template.guidId);
              }}
            >
              <Lucide icon="Settings2" aria-hidden="true" className="mr-2 h-4 w-4" />
              Dettagli
            </Menu.Item>
            <Menu.Item
              className="text-danger"
              onClick={(e: React.MouseEvent) => {
                e.stopPropagation();
                onDelete(template.guidId);
              }}
            >
              <Lucide icon="Trash2" aria-hidden="true" className="mr-2 h-4 w-4" />
              Elimina
            </Menu.Item>
          </Menu.Items>
        </Menu>
      </div>

      {/* Type badge */}
      <div className="px-5 pb-3">
        <Badge
          variant={isManuale ? 'warning' : 'success'}
          size="sm"
        >
          {isManuale ? 'Manuale' : 'Automatico'}
        </Badge>
      </div>

      {/* Stats grid */}
      <ElencoDati
        disposizione="griglia"
        className="grid-cols-2 gap-x-4 gap-y-3 px-5 pb-4 sm:grid-cols-2 lg:grid-cols-2"
        voci={[
          { etichetta: 'Quantità', valore: <span className="tabular-nums">{template.quantita}</span> },
          {
            etichetta: 'Kit creati',
            valore:
              template.quantitaKit > 0 ? (
                <Badge variant="info" size="sm">
                  {template.quantitaKit}
                </Badge>
              ) : (
                <TestoVuoto as="span" misura="xs" className="font-normal">Nessuno</TestoVuoto>
              ),
          },
          { etichetta: 'Export', valore: <span className="tabular-nums">{template.tipiDiExportInKit?.length ?? 0}</span> },
          { etichetta: 'Declinazioni', valore: <span className="tabular-nums">{template.declinazioni?.length ?? 0}</span> },
        ]}
      />

      {/* Footer action */}
      <div className="px-5 pb-5">
        <Button
          variant="outline-secondary"
          size="sm"
          className="w-full justify-center"
          onClick={(e: React.MouseEvent) => {
            e.stopPropagation();
            onNavigateDetails(template.guidId);
          }}
        >
          <Lucide icon="Settings2" aria-hidden="true" className="w-3.5 h-3.5 mr-1.5" />
          Gestisci template
        </Button>
      </div>
    </motion.div>
  );
}
