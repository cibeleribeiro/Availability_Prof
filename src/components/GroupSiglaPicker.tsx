import { useState } from 'react';
import { Check, Edit3, Plus, X } from 'lucide-react';

interface GroupSiglaPickerProps {
  selectedSigla: string;
  availableSiglas: string[];
  onSelectSigla: (sigla: string) => Promise<void> | void;
  onRenameCatalogSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteCatalogSigla?: (sigla: string) => Promise<void> | void;
  compact?: boolean;
}

export function GroupSiglaPicker({
  selectedSigla,
  availableSiglas,
  onSelectSigla,
  onRenameCatalogSigla,
  onDeleteCatalogSigla,
  compact = false,
}: GroupSiglaPickerProps) {
  const [customSigla, setCustomSigla] = useState('');
  const [editingSigla, setEditingSigla] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  const selectedLower = selectedSigla.trim().toLowerCase();

  async function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = customSigla.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    await onSelectSigla(clean);
    setCustomSigla('');
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {availableSiglas.length === 0 && (
          <span className="text-[11px] text-slate-500">
            Nenhuma sigla ativa em &ldquo;Siglas de Grupos&rdquo;. Digite uma abaixo:
          </span>
        )}
        {availableSiglas.map((sigla) => {
          const active = sigla.trim().toLowerCase() === selectedLower;
          if (editingSigla === sigla && onRenameCatalogSigla) {
            return (
              <form
                key={sigla}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = editingValue.trim().replace(/\s+/g, ' ');
                  if (!clean || renamingBusy) return;
                  setRenamingBusy(true);
                  try {
                    await onRenameCatalogSigla(sigla, clean);
                    setEditingSigla(null);
                  } finally {
                    setRenamingBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-400 bg-white px-1.5 py-0.5 shadow-2xs"
              >
                <input
                  type="text"
                  autoFocus
                  value={editingValue}
                  onChange={(e) => setEditingValue(e.target.value)}
                  aria-label={`Novo nome para tag ${sigla}`}
                  className="w-24 text-[11px] font-bold text-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!editingValue.trim() || renamingBusy}
                  title="Salvar novo nome da tag"
                  className="rounded bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="Cancelar edição"
                  onClick={() => setEditingSigla(null)}
                  className="rounded p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </form>
            );
          }
          return (
            <div
              key={sigla}
              className={`inline-flex items-center rounded-md border text-[11px] font-bold transition ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectSigla(active ? '' : sigla)}
                className={`inline-flex items-center gap-1 py-0.5 cursor-pointer ${
                  onDeleteCatalogSigla || onRenameCatalogSigla ? 'pl-2 pr-1' : 'px-2'
                }`}
              >
                {active && <Check className="h-3 w-3 shrink-0" />}
                <span>{sigla}</span>
              </button>
              {onRenameCatalogSigla && (
                <button
                  type="button"
                  title={`Editar tag "${sigla}"`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingSigla(sigla);
                    setEditingValue(sigla);
                  }}
                  className={`rounded p-0.5 transition cursor-pointer ${
                    active
                      ? 'text-white/70 hover:bg-white/20 hover:text-white'
                      : 'text-slate-400 hover:bg-indigo-100 hover:text-indigo-700'
                  }`}
                >
                  <Edit3 className="h-2.5 w-2.5" />
                </button>
              )}
              {onDeleteCatalogSigla && (
                <button
                  type="button"
                  title={`Apagar tag "${sigla}" do catálogo`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCatalogSigla(sigla);
                  }}
                  className={`mr-0.5 rounded p-0.5 transition cursor-pointer ${
                    active
                      ? 'text-white/70 hover:bg-white/20 hover:text-white'
                      : 'text-slate-400 hover:bg-rose-100 hover:text-rose-700'
                  }`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        {selectedSigla && (
          <button
            type="button"
            onClick={() => onSelectSigla('')}
            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
          >
            <X className="h-3 w-3" />
            Remover sigla
          </button>
        )}
      </div>

      <form
        onSubmit={handleCustomSubmit}
        className={`flex items-center gap-1.5 ${compact ? 'max-w-xs' : 'max-w-sm'}`}
      >
        <input
          type="text"
          value={customSigla}
          onChange={(e) => setCustomSigla(e.target.value)}
          placeholder="Digitar / inserir nova sigla (ex.: G3, 5ºB)..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        <button
          type="submit"
          disabled={!customSigla.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Aplicar
        </button>
      </form>
    </div>
  );
}

interface TeacherGroupPickerProps {
  selectedGroups: string[];
  availableSiglas: string[];
  onChangeGroups: (nextGroups: string[]) => Promise<void> | void;
  onCreateSigla?: (sigla: string) => Promise<void> | void;
  onRenameCatalogSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteCatalogSigla?: (sigla: string) => Promise<void> | void;
  compact?: boolean;
}

export function TeacherGroupPicker({
  selectedGroups,
  availableSiglas,
  onChangeGroups,
  onCreateSigla,
  onRenameCatalogSigla,
  onDeleteCatalogSigla,
  compact = false,
}: TeacherGroupPickerProps) {
  const [customGroup, setCustomGroup] = useState('');
  const [editingSigla, setEditingSigla] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  const selectedLower = new Set(selectedGroups.map((g) => g.trim().toLowerCase()));

  const allOptions = Array.from(
    new Map(
      [...availableSiglas, ...selectedGroups]
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter(Boolean)
        .map((s) => [s.toLowerCase(), s])
    ).values()
  );

  async function toggleGroup(sigla: string) {
    const key = sigla.trim().toLowerCase();
    const exists = selectedLower.has(key);
    const next = exists
      ? selectedGroups.filter((g) => g.trim().toLowerCase() !== key)
      : [...selectedGroups, sigla];
    await onChangeGroups(next);
  }

  async function handleCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = customGroup.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (onCreateSigla) {
      await onCreateSigla(clean);
    }
    if (!selectedLower.has(clean.toLowerCase())) {
      await onChangeGroups([...selectedGroups, clean]);
    }
    setCustomGroup('');
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {allOptions.length === 0 && (
          <span className="text-[11px] text-slate-500">
            Nenhuma sigla ativa em &ldquo;Siglas de Grupos&rdquo;. Digite uma abaixo:
          </span>
        )}
        {allOptions.map((sigla) => {
          const active = selectedLower.has(sigla.toLowerCase());
          if (editingSigla === sigla && onRenameCatalogSigla) {
            return (
              <form
                key={sigla}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = editingValue.trim().replace(/\s+/g, ' ');
                  if (!clean || renamingBusy) return;
                  setRenamingBusy(true);
                  try {
                    await onRenameCatalogSigla(sigla, clean);
                    setEditingSigla(null);
                  } finally {
                    setRenamingBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-400 bg-white px-1.5 py-0.5 shadow-2xs"
              >
                <input
                  type="text"
                  autoFocus
                  value={editingValue}
                  onChange={(e) => setEditingValue(e.target.value)}
                  aria-label={`Novo nome para tag ${sigla}`}
                  className="w-24 text-[11px] font-bold text-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!editingValue.trim() || renamingBusy}
                  title="Salvar novo nome da tag"
                  className="rounded bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="Cancelar edição"
                  onClick={() => setEditingSigla(null)}
                  className="rounded p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </form>
            );
          }
          return (
            <div
              key={sigla}
              className={`inline-flex items-center rounded-md border text-[11px] font-bold transition ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleGroup(sigla)}
                className={`inline-flex items-center gap-1 py-0.5 cursor-pointer ${
                  onDeleteCatalogSigla || onRenameCatalogSigla ? 'pl-2 pr-1' : 'px-2'
                }`}
              >
                {active && <Check className="h-3 w-3 shrink-0" />}
                <span>{sigla}</span>
              </button>
              {onRenameCatalogSigla && (
                <button
                  type="button"
                  title={`Editar tag "${sigla}"`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingSigla(sigla);
                    setEditingValue(sigla);
                  }}
                  className={`rounded p-0.5 transition cursor-pointer ${
                    active
                      ? 'text-white/70 hover:bg-white/20 hover:text-white'
                      : 'text-slate-400 hover:bg-indigo-100 hover:text-indigo-700'
                  }`}
                >
                  <Edit3 className="h-2.5 w-2.5" />
                </button>
              )}
              {onDeleteCatalogSigla && (
                <button
                  type="button"
                  title={`Apagar tag "${sigla}" do catálogo`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCatalogSigla(sigla);
                  }}
                  className={`mr-0.5 rounded p-0.5 transition cursor-pointer ${
                    active
                      ? 'text-white/70 hover:bg-white/20 hover:text-white'
                      : 'text-slate-400 hover:bg-rose-100 hover:text-rose-700'
                  }`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        {selectedGroups.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeGroups([])}
            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
          >
            <X className="h-3 w-3" />
            Limpar grupos
          </button>
        )}
      </div>

      <form
        onSubmit={handleCustomSubmit}
        className={`flex items-center gap-1.5 ${compact ? 'max-w-xs' : 'max-w-sm'}`}
      >
        <input
          type="text"
          value={customGroup}
          onChange={(e) => setCustomGroup(e.target.value)}
          placeholder="Adicionar novo grupo (ex.: G3, 5ºB)..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        <button
          type="submit"
          disabled={!customGroup.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar
        </button>
      </form>
    </div>
  );
}
