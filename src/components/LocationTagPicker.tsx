import { useState } from 'react';
import { Check, MapPin, Plus, X } from 'lucide-react';
import { getLocationColorTheme } from '../data/schedules';

interface LocationTagPickerProps {
  selectedTags: string[];
  availableTags: string[];
  onChangeTags: (nextTags: string[]) => void;
  onCreateTag: (newTag: string) => Promise<void> | void;
  onDeleteCatalogTag?: (tag: string) => Promise<void> | void;
  compact?: boolean;
}

export function LocationTagPicker({
  selectedTags,
  availableTags,
  onChangeTags,
  onCreateTag,
  onDeleteCatalogTag,
  compact = false,
}: LocationTagPickerProps) {
  const [newTagName, setNewTagName] = useState('');

  const selectedLower = new Set(selectedTags.map((t) => t.trim().toLowerCase()));

  function removeTag(tag: string) {
    const key = tag.trim().toLowerCase();
    onChangeTags(selectedTags.filter((t) => t.trim().toLowerCase() !== key));
  }

  function toggleTag(tag: string) {
    const key = tag.trim().toLowerCase();
    if (selectedLower.has(key)) {
      removeTag(tag);
    } else {
      onChangeTags([...selectedTags, tag]);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const clean = newTagName.trim().replace(/\s+/g, ' ');
    if (!clean) return;

    await onCreateTag(clean);
    if (!selectedLower.has(clean.toLowerCase())) {
      onChangeTags([...selectedTags, clean]);
    }
    setNewTagName('');
  }

  return (
    <div className="space-y-3">
      {/* Locais atualmente vinculados ao professor (com botão X para excluir) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
            <MapPin className="h-3 w-3 text-indigo-600" />
            Locais atribuídos ({selectedTags.length}):
          </span>
          {selectedTags.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeTags([])}
              className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              Excluir todos
            </button>
          )}
        </div>
        {selectedTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => {
              const theme = getLocationColorTheme(tag, availableTags);
              return (
                <span
                  key={tag}
                  className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold ${theme.badge}`}
                >
                  <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                  <span>{tag}</span>
                  <button
                    type="button"
                    title={`Excluir local "${tag}" deste professor`}
                    onClick={() => removeTag(tag)}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-black/15 transition cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400 italic">
            Nenhum local atribuído ainda. Clique abaixo para adicionar.
          </div>
        )}
      </div>

      {/* Catálogo clicável para adicionar, remover do professor ou excluir do catálogo */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold text-slate-500">
          Clique no local para vincular ao professor{onDeleteCatalogTag ? ' (ou no × para excluir local)' : ''}:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {availableTags.map((tag) => {
            const active = selectedLower.has(tag.trim().toLowerCase());
            const theme = getLocationColorTheme(tag, availableTags);
            return (
              <div
                key={tag}
                className={`inline-flex items-center rounded-full border text-[11px] font-semibold transition ${
                  active
                    ? `${theme.badge} ring-2 ring-slate-900/20 shadow-2xs`
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleTag(tag)}
                  title={
                    active
                      ? `Clique para desvincular "${tag}" deste professor`
                      : `Clique para vincular "${tag}" a este professor`
                  }
                  className={`inline-flex items-center gap-1.5 py-1 cursor-pointer ${
                    onDeleteCatalogTag ? 'pl-2.5 pr-1' : 'px-2.5'
                  }`}
                >
                  {active ? (
                    <Check className="h-3 w-3 shrink-0" />
                  ) : (
                    <>
                      <Plus className="h-3 w-3 opacity-60 shrink-0" />
                      <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                    </>
                  )}
                  <span>{tag}</span>
                </button>
                {onDeleteCatalogTag && (
                  <button
                    type="button"
                    title={`Excluir local "${tag}" do catálogo`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCatalogTag(tag);
                    }}
                    className="mr-1 rounded-full p-0.5 opacity-60 hover:opacity-100 hover:bg-rose-100 hover:text-rose-700 transition cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Criar e adicionar nova tag de local */}
      <form
        onSubmit={handleCreate}
        className={`flex items-center gap-2 ${compact ? 'max-w-sm' : 'max-w-md'}`}
      >
        <input
          type="text"
          value={newTagName}
          onChange={(e) => setNewTagName(e.target.value)}
          placeholder="Adicionar novo local (ex.: Laboratório, Sala 3)..."
          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        <button
          type="submit"
          disabled={!newTagName.trim()}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar local
        </button>
      </form>
    </div>
  );
}
