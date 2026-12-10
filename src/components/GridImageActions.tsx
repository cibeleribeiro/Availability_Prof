import { useState } from 'react';
import { ImageDown, Loader2, Printer } from 'lucide-react';
import { downloadGridImages, printGridImages } from '../services/printImageUtils';

interface GridImageActionsProps {
  title: string;
  fileBaseName: string;
  /** Por padrão busca o ancestral com [data-image-capture] mais próximo */
  getTargetElement?: (triggerEl: HTMLElement) => HTMLElement | null;
  compact?: boolean;
  printLabel?: string;
}

export function GridImageActions({
  title,
  fileBaseName,
  getTargetElement,
  compact = false,
  printLabel = 'Imprimir Grade',
}: GridImageActionsProps) {
  const [busyMode, setBusyMode] = useState<'print' | 'download' | null>(null);

  function resolveElement(triggerEl: HTMLElement): HTMLElement | null {
    if (getTargetElement) {
      return getTargetElement(triggerEl);
    }
    return triggerEl.closest<HTMLElement>('[data-image-capture]');
  }

  async function handlePrint(e: React.MouseEvent<HTMLButtonElement>) {
    if (busyMode) return;
    const target = resolveElement(e.currentTarget);
    if (!target) {
      window.print();
      return;
    }
    setBusyMode('print');
    try {
      await printGridImages(target, title);
    } finally {
      setBusyMode(null);
    }
  }

  async function handleDownload(e: React.MouseEvent<HTMLButtonElement>) {
    if (busyMode) return;
    const target = resolveElement(e.currentTarget);
    if (!target) return;
    setBusyMode('download');
    try {
      await downloadGridImages(target, fileBaseName);
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div className="inline-flex items-center gap-1.5 no-print">
      <button
        type="button"
        onClick={handlePrint}
        disabled={busyMode !== null}
        title={`Imprimir apenas a grade (${title}) com todas as cores`}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60 transition cursor-pointer shadow-2xs ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        }`}
      >
        {busyMode === 'print' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
        ) : (
          <Printer className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>{busyMode === 'print' ? 'Preparando...' : printLabel}</span>
      </button>

      <button
        type="button"
        onClick={handleDownload}
        disabled={busyMode !== null}
        title={`Baixar imagem PNG de "${title}"`}
        className={`inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition cursor-pointer shadow-2xs ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        {busyMode === 'download' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
        ) : (
          <ImageDown className="h-3.5 w-3.5 text-slate-600 shrink-0" />
        )}
        <span>PNG</span>
      </button>
    </div>
  );
}
