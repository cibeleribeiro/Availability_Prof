import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Filter, Layers, Tag, X } from 'lucide-react';
import { parseGroupTagParts, splitGroupTags } from '../data/schedules';

interface GroupTagBadgeProps {
  value: string;
  size?: 'xs' | 'sm';
}

/**
 * Exibe a tag destacando visualmente:
 * - Parte antes do traço: Agrupada (ex.: Agr.VI, IVA, V)
 * - Parte depois do traço: Grupo (ex.: G1, GA1, G2)
 */
export function GroupTagBadge({ value, size = 'xs' }: GroupTagBadgeProps) {
  const tags = splitGroupTags(value);
  if (tags.length === 0) return null;

  const textSize = size === 'sm' ? 'text-[10px]' : 'text-[9px]';
  const padY = size === 'sm' ? 'py-0.5' : 'py-0.5';

  return (
    <span className="inline-flex items-center gap-0.5 flex-wrap shrink-0 max-w-full">
      {tags.map((tag, idx) => {
        const { agrupada, grupo, hasDash } = parseGroupTagParts(tag);
        if (!hasDash || !grupo) {
          return (
            <span
              key={`${tag}-${idx}`}
              title={`Agrupada: ${agrupada}`}
              className={`inline-flex items-center rounded bg-slate-900 px-1.5 ${padY} ${textSize} font-bold text-white leading-none`}
            >
              {agrupada}
            </span>
          );
        }
        return (
          <span
            key={`${tag}-${idx}`}
            title={`Agrupada: ${agrupada} • Grupo: ${grupo}`}
            className={`inline-flex items-center overflow-hidden rounded border border-slate-900/20 ${textSize} font-bold leading-none shadow-2xs`}
          >
            <span className={`bg-slate-900 text-white px-1 ${padY}`}>
              {agrupada}
            </span>
            <span className={`bg-indigo-600 text-white px-1 ${padY} border-l border-white/25`}>
              {grupo}
            </span>
          </span>
        );
      })}
    </span>
  );
}

interface AgrupadaGrupoFilterBarProps {
  availableAgrupadas: string[];
  availableGrupos: string[];
  selectedAgrupadas: string[];
  selectedGrupos: string[];
  onChangeSelectedAgrupadas: (next: string[]) => void;
  onChangeSelectedGrupos: (next: string[]) => void;
  compact?: boolean;
}

export function AgrupadaGrupoFilterBar({
  availableAgrupadas,
  availableGrupos,
  selectedAgrupadas,
  selectedGrupos,
  onChangeSelectedAgrupadas,
  onChangeSelectedGrupos,
  compact = false,
}: AgrupadaGrupoFilterBarProps) {
  const [openMenu, setOpenMenu] = useState<'agrupada' | 'grupo' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const toggleItem = (
    item: string,
    current: string[],
    onChange: (next: string[]) => void
  ) => {
    const low = item.trim().toLowerCase();
    const exists = current.some((x) => x.trim().toLowerCase() === low);
    if (exists) {
      onChange(current.filter((x) => x.trim().toLowerCase() !== low));
    } else {
      onChange([...current, item]);
    }
  };

  const hasActiveFilter = selectedAgrupadas.length > 0 || selectedGrupos.length > 0;

  return (
    <div
      ref={containerRef}
      className={`flex flex-wrap items-center gap-2 no-print ${compact ? '' : 'w-full'}`}
    >
      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
        <Filter className="h-3 w-3 text-indigo-600" />
        Agrupadas & Grupos:
      </span>

      {/* Seletor multi-seleção de Agrupadas */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'agrupada' ? null : 'agrupada'))}
          aria-expanded={openMenu === 'agrupada'}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            selectedAgrupadas.length > 0
              ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" />
          <span>
            {selectedAgrupadas.length === 0
              ? 'Agrupadas (Todas)'
              : `Agrupadas (${selectedAgrupadas.length})`}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              openMenu === 'agrupada' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openMenu === 'agrupada' && (
          <div className="absolute left-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl z-40 space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-900">
                Selecionar Agrupada(s)
              </span>
              {selectedAgrupadas.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeSelectedAgrupadas([])}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
            {availableAgrupadas.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">
                Nenhuma agrupada cadastrada ainda.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto flex flex-wrap gap-1.5 py-0.5">
                {availableAgrupadas.map((ag) => {
                  const checked = selectedAgrupadas.some(
                    (s) => s.toLowerCase() === ag.toLowerCase()
                  );
                  return (
                    <button
                      key={ag}
                      type="button"
                      onClick={() =>
                        toggleItem(ag, selectedAgrupadas, onChangeSelectedAgrupadas)
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                        checked
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 shrink-0" />}
                      <span>{ag}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Seletor multi-seleção de Grupos */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === 'grupo' ? null : 'grupo'))}
          aria-expanded={openMenu === 'grupo'}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
            selectedGrupos.length > 0
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Tag className="h-3.5 w-3.5 shrink-0" />
          <span>
            {selectedGrupos.length === 0
              ? 'Grupos (Todos)'
              : `Grupos (${selectedGrupos.length})`}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              openMenu === 'grupo' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {openMenu === 'grupo' && (
          <div className="absolute left-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl z-40 space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs font-bold text-slate-900">
                Selecionar Grupo(s)
              </span>
              {selectedGrupos.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeSelectedGrupos([])}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
            {availableGrupos.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">
                Nenhum grupo (código após o traço) cadastrado ainda.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto flex flex-wrap gap-1.5 py-0.5">
                {availableGrupos.map((gr) => {
                  const checked = selectedGrupos.some(
                    (s) => s.toLowerCase() === gr.toLowerCase()
                  );
                  return (
                    <button
                      key={gr}
                      type="button"
                      onClick={() =>
                        toggleItem(gr, selectedGrupos, onChangeSelectedGrupos)
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                        checked
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-indigo-50/50 text-indigo-900 hover:bg-indigo-100'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3 shrink-0" />}
                      <span>{gr}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pílulas selecionadas ativas + Limpar */}
      {selectedAgrupadas.map((ag) => (
        <span
          key={`ag-${ag}`}
          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white"
        >
          <span>Agrupada: {ag}</span>
          <button
            type="button"
            title={`Remover filtro da agrupada ${ag}`}
            onClick={() =>
              onChangeSelectedAgrupadas(
                selectedAgrupadas.filter((x) => x.toLowerCase() !== ag.toLowerCase())
              )
            }
            className="rounded-full p-0.5 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {selectedGrupos.map((gr) => (
        <span
          key={`gr-${gr}`}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white"
        >
          <span>Grupo: {gr}</span>
          <button
            type="button"
            title={`Remover filtro do grupo ${gr}`}
            onClick={() =>
              onChangeSelectedGrupos(
                selectedGrupos.filter((x) => x.toLowerCase() !== gr.toLowerCase())
              )
            }
            className="rounded-full p-0.5 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {hasActiveFilter && (
        <button
          type="button"
          onClick={() => {
            onChangeSelectedAgrupadas([]);
            onChangeSelectedGrupos([]);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
        >
          <X className="h-3 w-3" />
          Limpar seleção
        </button>
      )}
    </div>
  );
}
