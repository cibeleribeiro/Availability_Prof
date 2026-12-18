import { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Plus, Replace, RotateCcw, X } from 'lucide-react';
import {
  NO_GROUP_SLOT_VALUE,
  isNoGroupTag,
  parseGroupTagParts,
  splitGroupTags,
} from '../data/schedules';

function resolveAgrupadaGrupoTag(
  agrupada: string,
  grupo: string,
  referenceSiglas: string[]
): string {
  const ag = agrupada.trim().replace(/\s+/g, ' ');
  const gr = grupo.trim().replace(/\s+/g, ' ');
  if (ag && gr) {
    const agLow = ag.toLowerCase();
    const grLow = gr.toLowerCase();
    const existing = referenceSiglas.find((tag) => {
      const p = parseGroupTagParts(tag);
      return p.agrupada.toLowerCase() === agLow && p.grupo.toLowerCase() === grLow;
    });
    if (existing) return existing;
    return `${ag} - ${gr}`;
  }
  if (ag) return ag;
  if (gr) return gr;
  return '';
}

function uniqueSortedNormalized(items: string[], extra?: string): string[] {
  const map = new Map<string, string>();
  for (const item of [...items, ...(extra ? [extra] : [])]) {
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean || isNoGroupTag(clean)) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
  );
}

interface GroupSiglaPickerProps {
  selectedSigla: string;
  availableSiglas: string[];
  availableAgrupadas?: string[];
  availableGrupos?: string[];
  allowMultiple?: boolean;
  isExplicitOverride?: boolean;
  isExplicitNoGroup?: boolean;
  hasTeacherDefaultGroup?: boolean;
  teacherDefaultLabel?: string;
  onSelectSigla: (sigla: string) => Promise<void> | void;
  onRenameCatalogSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteCatalogSigla?: (sigla: string) => Promise<void> | void;
  compact?: boolean;
}

export function GroupSiglaPicker({
  selectedSigla,
  availableSiglas,
  availableAgrupadas = [],
  availableGrupos = [],
  allowMultiple = false,
  isExplicitOverride = false,
  isExplicitNoGroup = false,
  hasTeacherDefaultGroup = false,
  teacherDefaultLabel = '',
  onSelectSigla,
  onRenameCatalogSigla,
  onDeleteCatalogSigla,
  compact = false,
}: GroupSiglaPickerProps) {
  const selectedTags = useMemo(() => splitGroupTags(selectedSigla), [selectedSigla]);
  const selectedTagSet = useMemo(
    () => new Set(selectedTags.map((s) => s.toLowerCase())),
    [selectedTags]
  );

  const parsedCurrent = useMemo(
    () => parseGroupTagParts(selectedTags[selectedTags.length - 1] ?? ''),
    [selectedTags]
  );
  const [agInput, setAgInput] = useState(parsedCurrent.agrupada);
  const [grInput, setGrInput] = useState(parsedCurrent.grupo);
  const [editingSigla, setEditingSigla] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  useEffect(() => {
    setAgInput(parsedCurrent.agrupada);
    setGrInput(parsedCurrent.grupo);
  }, [parsedCurrent.agrupada, parsedCurrent.grupo]);

  const agOptions = useMemo(
    () =>
      uniqueSortedNormalized(
        [
          ...availableAgrupadas,
          ...availableSiglas.map((s) => parseGroupTagParts(s).agrupada),
        ],
        agInput
      ),
    [availableAgrupadas, availableSiglas, agInput]
  );

  const grOptions = useMemo(
    () =>
      uniqueSortedNormalized(
        [
          ...availableGrupos,
          ...availableSiglas.map((s) => parseGroupTagParts(s).grupo),
        ],
        grInput
      ),
    [availableGrupos, availableSiglas, grInput]
  );

  const quickSiglas = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of [...availableSiglas, ...selectedTags]) {
      const clean = s.trim().replace(/\s+/g, ' ');
      if (!clean || isNoGroupTag(clean)) continue;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    }
    return Array.from(map.values());
  }, [availableSiglas, selectedTags]);

  const combinedInput = resolveAgrupadaGrupoTag(agInput, grInput, [
    ...availableSiglas,
    ...selectedTags,
  ]);

  async function applySiglaList(nextList: string[]) {
    if (nextList.length === 0) {
      await onSelectSigla(hasTeacherDefaultGroup ? NO_GROUP_SLOT_VALUE : '');
      return;
    }
    await onSelectSigla(nextList.join(', '));
  }

  async function handlePillClick(sigla: string) {
    const low = sigla.trim().toLowerCase();
    const active = selectedTagSet.has(low);
    if (allowMultiple) {
      const next = active
        ? selectedTags.filter((item) => item.toLowerCase() !== low)
        : [...selectedTags, sigla];
      await applySiglaList(next);
      return;
    }
    await onSelectSigla(
      active ? (hasTeacherDefaultGroup ? NO_GROUP_SLOT_VALUE : '') : sigla
    );
  }

  async function handleAgrupadaGrupoSubmit(
    e: React.FormEvent,
    mode: 'auto' | 'add' | 'replace' = 'auto'
  ) {
    e.preventDefault();
    if (!combinedInput) {
      if (selectedTags.length > 0 || hasTeacherDefaultGroup) {
        await onSelectSigla(hasTeacherDefaultGroup ? NO_GROUP_SLOT_VALUE : '');
      }
      return;
    }
    if (allowMultiple && mode !== 'replace' && selectedTags.length > 0) {
      if (selectedTagSet.has(combinedInput.toLowerCase())) return;
      await applySiglaList([...selectedTags, combinedInput]);
      return;
    }
    await onSelectSigla(combinedInput);
  }

  return (
    <div className="space-y-2.5">
      {allowMultiple && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 space-y-1.5">
          <div className="text-[11px] font-semibold text-indigo-900">
            Educação Física: você pode combinar mais de uma agrupada e grupo juntos nesta aula.
          </div>
          {selectedTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wide text-indigo-700 mr-1">
                Selecionados:
              </span>
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 pl-2 pr-1 py-0.5 text-[11px] font-bold text-white"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    title={`Retirar "${tag}" desta aula`}
                    onClick={() =>
                      void applySiglaList(
                        selectedTags.filter(
                          (item) => item.toLowerCase() !== tag.toLowerCase()
                        )
                      )
                    }
                    className="rounded p-0.5 hover:bg-white/20 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Editor direto de Agrupada + Grupo */}
      <form
        onSubmit={(e) => void handleAgrupadaGrupoSubmit(e, 'auto')}
        className="rounded-lg border border-indigo-200/80 bg-white p-2.5 space-y-2"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Agrupada / Turma
            </label>
            <div className="flex items-center gap-1">
              <select
                aria-label="Selecionar agrupada desta aula"
                value={
                  agOptions.find((o) => o.toLowerCase() === agInput.trim().toLowerCase()) ??
                  ''
                }
                onChange={(e) => setAgInput(e.target.value)}
                className="w-1/2 rounded-md border border-slate-300 bg-slate-50 px-1.5 py-1 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Sem agrupada</option>
                {agOptions.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={agInput}
                onChange={(e) => setAgInput(e.target.value)}
                placeholder="Ou digite (ex.: Agr.VI)"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Grupo
            </label>
            <div className="flex items-center gap-1">
              <select
                aria-label="Selecionar grupo desta aula"
                value={
                  grOptions.find((o) => o.toLowerCase() === grInput.trim().toLowerCase()) ??
                  ''
                }
                onChange={(e) => setGrInput(e.target.value)}
                className="w-1/2 rounded-md border border-slate-300 bg-slate-50 px-1.5 py-1 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Sem grupo</option>
                {grOptions.map((gr) => (
                  <option key={gr} value={gr}>
                    {gr}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={grInput}
                onChange={(e) => setGrInput(e.target.value)}
                placeholder="Ou digite (ex.: G1)"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-slate-500">
            Resultado:{' '}
            <strong className="text-slate-900">
              {combinedInput || 'Sem agrupada / sem grupo'}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {allowMultiple && selectedTags.length > 0 ? (
              <>
                <button
                  type="submit"
                  disabled={!combinedInput || selectedTagSet.has(combinedInput.toLowerCase())}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar à aula
                </button>
                <button
                  type="button"
                  disabled={!combinedInput}
                  onClick={(e) => void handleAgrupadaGrupoSubmit(e, 'replace')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer shrink-0"
                >
                  <Replace className="h-3.5 w-3.5" />
                  Substituir
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={!combinedInput && selectedTags.length === 0 && isExplicitNoGroup}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
              >
                <Check className="h-3.5 w-3.5" />
                Aplicar nesta aula
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Pílulas rápidas e ações de remoção/padrão */}
      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
        {quickSiglas.map((sigla) => {
          const active = selectedTagSet.has(sigla.trim().toLowerCase());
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
                onClick={() => void handlePillClick(sigla)}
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
                  title={`Editar tag "${sigla}" em todo o sistema`}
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

        {hasTeacherDefaultGroup && (isExplicitOverride || isExplicitNoGroup) && (
          <button
            type="button"
            onClick={() => onSelectSigla('')}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Usar padrão ({teacherDefaultLabel})
          </button>
        )}

        {(selectedTags.length > 0 || (hasTeacherDefaultGroup && !isExplicitNoGroup)) && (
          <button
            type="button"
            onClick={() =>
              onSelectSigla(hasTeacherDefaultGroup ? NO_GROUP_SLOT_VALUE : '')
            }
            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
          >
            <X className="h-3 w-3" />
            Remover desta aula
          </button>
        )}
      </div>

      {!compact && quickSiglas.length === 0 && (
        <span className="block text-[11px] text-slate-500">
          Use os campos acima para definir Agrupada e Grupo desta aula.
        </span>
      )}
    </div>
  );
}

interface TeacherGroupPickerProps {
  selectedGroups: string[];
  availableSiglas: string[];
  availableAgrupadas?: string[];
  availableGrupos?: string[];
  focusTag?: string | null;
  onChangeGroups: (nextGroups: string[]) => Promise<void> | void;
  onCreateSigla?: (sigla: string) => Promise<void> | void;
  onRenameCatalogSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteCatalogSigla?: (sigla: string) => Promise<void> | void;
  compact?: boolean;
}

export function TeacherGroupPicker({
  selectedGroups,
  availableSiglas,
  availableAgrupadas = [],
  availableGrupos = [],
  focusTag = null,
  onChangeGroups,
  onCreateSigla,
  onRenameCatalogSigla,
  onDeleteCatalogSigla,
  compact = false,
}: TeacherGroupPickerProps) {
  const initialTag = focusTag?.trim() || selectedGroups[0] || '';
  const initialParsed = useMemo(() => parseGroupTagParts(initialTag), [initialTag]);
  const [agInput, setAgInput] = useState(initialParsed.agrupada);
  const [grInput, setGrInput] = useState(initialParsed.grupo);
  const [editingSigla, setEditingSigla] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [renamingBusy, setRenamingBusy] = useState(false);

  useEffect(() => {
    setAgInput(initialParsed.agrupada);
    setGrInput(initialParsed.grupo);
  }, [initialParsed.agrupada, initialParsed.grupo]);

  const selectedLower = new Set(selectedGroups.map((g) => g.trim().toLowerCase()));

  const allOptions = useMemo(
    () =>
      Array.from(
        new Map(
          [...availableSiglas, ...selectedGroups]
            .map((s) => s.trim().replace(/\s+/g, ' '))
            .filter((s) => Boolean(s) && !isNoGroupTag(s))
            .map((s) => [s.toLowerCase(), s])
        ).values()
      ),
    [availableSiglas, selectedGroups]
  );

  const agOptions = useMemo(
    () =>
      uniqueSortedNormalized(
        [
          ...availableAgrupadas,
          ...allOptions.map((s) => parseGroupTagParts(s).agrupada),
        ],
        agInput
      ),
    [availableAgrupadas, allOptions, agInput]
  );

  const grOptions = useMemo(
    () =>
      uniqueSortedNormalized(
        [
          ...availableGrupos,
          ...allOptions.map((s) => parseGroupTagParts(s).grupo),
        ],
        grInput
      ),
    [availableGrupos, allOptions, grInput]
  );

  const combinedInput = resolveAgrupadaGrupoTag(agInput, grInput, allOptions);

  async function toggleGroup(sigla: string) {
    const key = sigla.trim().toLowerCase();
    const exists = selectedLower.has(key);
    const next = exists
      ? selectedGroups.filter((g) => g.trim().toLowerCase() !== key)
      : [...selectedGroups, sigla];
    await onChangeGroups(next);
  }

  async function applyToTeacher(mode: 'replace' | 'add') {
    if (!combinedInput) return;
    if (onCreateSigla) {
      await onCreateSigla(combinedInput);
    }
    if (mode === 'replace') {
      if (focusTag && selectedGroups.length > 1) {
        const targetLow = focusTag.trim().toLowerCase();
        const next = selectedGroups.map((g) =>
          g.trim().toLowerCase() === targetLow ? combinedInput : g
        );
        const deduped = Array.from(
          new Map(next.map((s) => [s.toLowerCase(), s])).values()
        );
        await onChangeGroups(deduped);
      } else {
        await onChangeGroups([combinedInput]);
      }
      return;
    }
    if (!selectedLower.has(combinedInput.toLowerCase())) {
      await onChangeGroups([...selectedGroups, combinedInput]);
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Editor direto de Agrupada + Grupo do professor */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void applyToTeacher(selectedGroups.length > 0 ? 'replace' : 'add');
        }}
        className={`rounded-lg border border-slate-200 bg-white p-2.5 space-y-2 ${
          compact ? '' : 'max-w-2xl'
        }`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Agrupada / Turma
            </label>
            <div className="flex items-center gap-1">
              <select
                aria-label="Selecionar agrupada do professor"
                value={
                  agOptions.find((o) => o.toLowerCase() === agInput.trim().toLowerCase()) ??
                  ''
                }
                onChange={(e) => setAgInput(e.target.value)}
                className="w-1/2 rounded-md border border-slate-300 bg-slate-50 px-1.5 py-1 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Sem agrupada</option>
                {agOptions.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={agInput}
                onChange={(e) => setAgInput(e.target.value)}
                placeholder="Ou digite (ex.: Agr.VI)"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Grupo
            </label>
            <div className="flex items-center gap-1">
              <select
                aria-label="Selecionar grupo do professor"
                value={
                  grOptions.find((o) => o.toLowerCase() === grInput.trim().toLowerCase()) ??
                  ''
                }
                onChange={(e) => setGrInput(e.target.value)}
                className="w-1/2 rounded-md border border-slate-300 bg-slate-50 px-1.5 py-1 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Sem grupo</option>
                {grOptions.map((gr) => (
                  <option key={gr} value={gr}>
                    {gr}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={grInput}
                onChange={(e) => setGrInput(e.target.value)}
                placeholder="Ou digite (ex.: G1)"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-slate-500">
            Resultado:{' '}
            <strong className="text-slate-900">
              {combinedInput || 'Escolha ou digite acima'}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedGroups.length > 0 ? (
              <>
                <button
                  type="submit"
                  disabled={!combinedInput}
                  title={
                    focusTag
                      ? `Substituir "${focusTag}" por "${combinedInput}"`
                      : 'Substituir grupo atual do professor'
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
                >
                  <Replace className="h-3.5 w-3.5" />
                  {focusTag && selectedGroups.length > 1
                    ? `Alterar "${focusTag}"`
                    : 'Substituir grupo'}
                </button>
                <button
                  type="button"
                  disabled={!combinedInput || selectedLower.has(combinedInput.toLowerCase())}
                  onClick={() => void applyToTeacher('add')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar outro
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={!combinedInput}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Aplicar no professor
              </button>
            )}
          </div>
        </div>
      </form>

      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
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
                  title={`Editar tag "${sigla}" em todo o sistema`}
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
    </div>
  );
}
