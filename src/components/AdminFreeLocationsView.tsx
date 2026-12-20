import { useMemo, useState, type ReactNode } from 'react';
import {
  CalendarDays,
  Check,
  Clock,
  DoorOpen,
  Lock,
  MapPin,
  Plus,
  Search,
  Sun,
  Sunset,
  X,
} from 'lucide-react';
import {
  DAYS,
  SEGMENTS,
  SEGMENT_LIST,
  type DayKey,
  type PatioScheduleEntry,
  type SegmentConfig,
  type SegmentKey,
  type TeacherRecord,
  type TimeSlot,
  getEffectiveSlotLocations,
  getLocationColorTheme,
  isSlotAllowedOnDay,
} from '../data/schedules';
import type { OpenCellModalOptions } from './AdminScheduleViews';
import { GridImageActions } from './GridImageActions';

type FreeTableOrientation = 'by_time' | 'by_location';
type ShiftScope = 'all' | 'manha' | 'tarde';

interface BusyInterval {
  startMinutes: number;
  endMinutes: number;
}

interface UnifiedTimeRow {
  key: string;
  startMinutes: number;
  endMinutes: number;
  label: string;
  period: 'manha' | 'tarde';
  entries: Array<{ segment: SegmentConfig; slot: TimeSlot }>;
}

interface FreeWindow {
  startMinutes: number;
  endMinutes: number;
}

const SCHOOL_SHIFT_BANDS: Array<{
  key: 'manha' | 'tarde';
  label: string;
  startMin: number;
  endMin: number;
}> = [
  {
    key: 'manha',
    label: 'Manhã (08:00 – 13:00)',
    startMin: 8 * 60,
    endMin: 13 * 60,
  },
  {
    key: 'tarde',
    label: 'Tarde (13:30 – 18:00)',
    startMin: 13 * 60 + 30,
    endMin: 18 * 60,
  },
];

function formatMinutesLabel(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function mergeBusyIntervals(intervals: BusyInterval[]): FreeWindow[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes
  );
  const merged: FreeWindow[] = [
    { startMinutes: sorted[0].startMinutes, endMinutes: sorted[0].endMinutes },
  ];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.startMinutes <= last.endMinutes) {
      last.endMinutes = Math.max(last.endMinutes, cur.endMinutes);
    } else {
      merged.push({
        startMinutes: cur.startMinutes,
        endMinutes: cur.endMinutes,
      });
    }
  }
  return merged;
}

function computeFreeWindowsForBand(
  busyIntervals: BusyInterval[],
  bandStart: number,
  bandEnd: number
): FreeWindow[] {
  const relevant = mergeBusyIntervals(
    busyIntervals.filter(
      (b) => b.startMinutes < bandEnd && b.endMinutes > bandStart
    )
  );
  const free: FreeWindow[] = [];
  let cursor = bandStart;
  for (const b of relevant) {
    const clampedStart = Math.max(bandStart, b.startMinutes);
    const clampedEnd = Math.min(bandEnd, b.endMinutes);
    if (clampedStart > cursor) {
      free.push({ startMinutes: cursor, endMinutes: clampedStart });
    }
    cursor = Math.max(cursor, clampedEnd);
  }
  if (cursor < bandEnd) {
    free.push({ startMinutes: cursor, endMinutes: bandEnd });
  }
  return free;
}

interface AdminFreeLocationsViewProps {
  teachers: TeacherRecord[];
  allAvailableLocationTags: string[];
  patioEntries?: PatioScheduleEntry[];
  onOpenCellModal: (
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    preferredLocation?: string,
    preferredTeacherId?: string,
    options?: OpenCellModalOptions
  ) => void;
  onJumpToLocationView?: () => void;
  historyControls?: ReactNode;
}

export function AdminFreeLocationsView({
  teachers,
  allAvailableLocationTags,
  patioEntries = [],
  onOpenCellModal,
  onJumpToLocationView,
  historyControls,
}: AdminFreeLocationsViewProps) {
  const [orientation, setOrientation] =
    useState<FreeTableOrientation>('by_time');
  const [segmentScope, setSegmentScope] = useState<SegmentKey | 'all'>('all');
  const [shiftScope, setShiftScope] = useState<ShiftScope>('all');
  const [searchLoc, setSearchLoc] = useState('');
  const [selectedLocFilters, setSelectedLocFilters] = useState<string[]>([]);
  const [hideFullRows, setHideFullRows] = useState(false);

  // Ordena alfabeticamente todos os locais cadastrados/em uso na escola
  const orderedLocations = useMemo(
    () =>
      [...allAvailableLocationTags].sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
    [allAvailableLocationTags]
  );

  // Filtra os locais exibidos (busca textual + pílulas selecionadas)
  const visibleLocations = useMemo(() => {
    const q = searchLoc.trim().toLowerCase();
    const selectedSet = new Set(selectedLocFilters.map((l) => l.toLowerCase()));
    return orderedLocations.filter((loc) => {
      if (selectedSet.size > 0 && !selectedSet.has(loc.toLowerCase())) {
        return false;
      }
      if (q && !loc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [orderedLocations, searchLoc, selectedLocFilters]);

  // Mapa completo de ocupação real de cada local por dia considerando TODOS os segmentos e pátios das agrupadas
  const busyByLocationAndDay = useMemo(() => {
    const map = new Map<string, Record<DayKey, BusyInterval[]>>();
    for (const loc of orderedLocations) {
      map.set(loc.toLowerCase(), {
        seg: [],
        ter: [],
        qua: [],
        qui: [],
        sex: [],
      });
    }

    for (const t of teachers) {
      for (const seg of SEGMENT_LIST) {
        if (!t.segments.includes(seg.key)) continue;
        for (const day of DAYS) {
          const ids = t.availability[seg.key]?.[day.key] ?? [];
          for (const slotId of ids) {
            const slot = seg.slots.find((s) => s.id === slotId);
            if (!slot) continue;
            const effLocs = getEffectiveSlotLocations(
              t,
              seg.key,
              day.key,
              slotId
            );
            for (const loc of effLocs) {
              const key = loc.toLowerCase();
              let byDay = map.get(key);
              if (!byDay) {
                byDay = { seg: [], ter: [], qua: [], qui: [], sex: [] };
                map.set(key, byDay);
              }
              byDay[day.key].push({
                startMinutes: slot.startMinutes,
                endMinutes: slot.endMinutes,
              });
            }
          }
        }
      }
    }

    for (const entry of patioEntries) {
      const key = entry.location.trim().toLowerCase();
      if (!key) continue;
      let byDay = map.get(key);
      if (!byDay) {
        byDay = { seg: [], ter: [], qua: [], qui: [], sex: [] };
        map.set(key, byDay);
      }
      byDay[entry.day].push({
        startMinutes: entry.startMinutes,
        endMinutes: entry.endMinutes,
      });
    }

    return map;
  }, [orderedLocations, teachers, patioEntries]);

  function isLocationFreeInRange(
    loc: string,
    day: DayKey,
    startMinutes: number,
    endMinutes: number
  ): boolean {
    const intervals = busyByLocationAndDay.get(loc.toLowerCase())?.[day] ?? [];
    return !intervals.some(
      (b) => b.startMinutes < endMinutes && startMinutes < b.endMinutes
    );
  }

  // Constrói as linhas de horários (unificando faixas idênticas entre segmentos quando segmentScope === 'all')
  const unifiedTimeRows = useMemo(() => {
    const segments =
      segmentScope === 'all' ? SEGMENT_LIST : [SEGMENTS[segmentScope]];
    const rowMap = new Map<string, UnifiedTimeRow>();

    for (const seg of segments) {
      for (const slot of seg.slots) {
        const period: 'manha' | 'tarde' =
          slot.period ?? (slot.startMinutes < 13 * 60 + 20 ? 'manha' : 'tarde');
        if (shiftScope !== 'all' && period !== shiftScope) continue;
        const key = `${period}|${slot.startMinutes}|${slot.endMinutes}`;
        let row = rowMap.get(key);
        if (!row) {
          row = {
            key,
            startMinutes: slot.startMinutes,
            endMinutes: slot.endMinutes,
            label: `${formatMinutesLabel(slot.startMinutes)} – ${formatMinutesLabel(slot.endMinutes)}`,
            period,
            entries: [],
          };
          rowMap.set(key, row);
        }
        row.entries.push({ segment: seg, slot });
      }
    }

    return Array.from(rowMap.values()).sort(
      (a, b) =>
        a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes
    );
  }, [segmentScope, shiftScope]);

  const timeRowsByPeriod = useMemo(() => {
    const manha = unifiedTimeRows.filter((r) => r.period === 'manha');
    const tarde = unifiedTimeRows.filter((r) => r.period === 'tarde');
    const groups: Array<{
      key: 'manha' | 'tarde';
      label: string;
      rows: UnifiedTimeRow[];
    }> = [];
    if (manha.length > 0) {
      groups.push({ key: 'manha', label: 'Turno da Manhã', rows: manha });
    }
    if (tarde.length > 0) {
      groups.push({ key: 'tarde', label: 'Turno da Tarde', rows: tarde });
    }
    return groups;
  }, [unifiedTimeRows]);

  const activeShiftBands = useMemo(
    () =>
      shiftScope === 'all'
        ? SCHOOL_SHIFT_BANDS
        : SCHOOL_SHIFT_BANDS.filter((b) => b.key === shiftScope),
    [shiftScope]
  );

  // Estatísticas rápidas do conjunto de locais visíveis
  const summaryStats = useMemo(() => {
    let totallyFreeCount = 0;
    let totalFreeCellSlots = 0;
    let totalPossibleCellSlots = 0;

    for (const loc of visibleLocations) {
      const byDay = busyByLocationAndDay.get(loc.toLowerCase());
      const hasAnyClass = DAYS.some((d) => (byDay?.[d.key]?.length ?? 0) > 0);
      if (!hasAnyClass) totallyFreeCount += 1;
    }

    for (const row of unifiedTimeRows) {
      for (const day of DAYS) {
        const allowed = row.entries.some((e) =>
          isSlotAllowedOnDay(e.slot, day.key)
        );
        if (!allowed) continue;
        totalPossibleCellSlots += visibleLocations.length;
        for (const loc of visibleLocations) {
          if (
            isLocationFreeInRange(
              loc,
              day.key,
              row.startMinutes,
              row.endMinutes
            )
          ) {
            totalFreeCellSlots += 1;
          }
        }
      }
    }

    return {
      totalLocations: visibleLocations.length,
      totallyFreeCount,
      totalFreeCellSlots,
      totalPossibleCellSlots,
    };
  }, [visibleLocations, busyByLocationAndDay, unifiedTimeRows]);

  function toggleLocationFilter(loc: string): void {
    const low = loc.toLowerCase();
    setSelectedLocFilters((prev) =>
      prev.some((x) => x.toLowerCase() === low)
        ? prev.filter((x) => x.toLowerCase() !== low)
        : [...prev, loc]
    );
  }

  return (
    <div className="space-y-4">
      {/* Painel superior de controles e filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <DoorOpen className="h-4 w-4 text-emerald-600" />
              Todos os Locais Livres da Escola (Tabela Unificada)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Veja em uma única tabela todos os espaços disponíveis da escola em cada dia e horário,
              considerando simultaneamente Educação Infantil, Fundamental I e Fundamental II.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternador: Grade por Horário vs Matriz por Local */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setOrientation('by_time')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  orientation === 'by_time'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                Horários × Dias
              </button>
              <button
                type="button"
                onClick={() => setOrientation('by_location')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  orientation === 'by_location'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                Locais × Dias
              </button>
            </div>

            {orientation === 'by_time' && (
              <select
                value={segmentScope}
                onChange={(e) =>
                  setSegmentScope(e.target.value as SegmentKey | 'all')
                }
                aria-label="Filtrar grade de horários por segmento"
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <option value="all">Todos os segmentos (grade unificada)</option>
                {SEGMENT_LIST.map((seg) => (
                  <option key={seg.key} value={seg.key}>
                    Horários: {seg.name}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { key: 'all', label: 'Dia inteiro' },
                  { key: 'manha', label: 'Manhã' },
                  { key: 'tarde', label: 'Tarde' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setShiftScope(item.key)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    shiftScope === item.key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.key === 'manha' && (
                    <Sun className="h-3 w-3 text-amber-500" />
                  )}
                  {item.key === 'tarde' && (
                    <Sunset className="h-3 w-3 text-orange-500" />
                  )}
                  {item.label}
                </button>
              ))}
            </div>

            {orientation === 'by_time' && (
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideFullRows}
                  onChange={(e) => setHideFullRows(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Ocultar horários sem sala livre</span>
              </label>
            )}

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchLoc}
                onChange={(e) => setSearchLoc(e.target.value)}
                placeholder="Buscar local..."
                className="w-36 sm:w-44 rounded-xl border border-slate-300 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              />
              {searchLoc && (
                <button
                  type="button"
                  onClick={() => setSearchLoc('')}
                  title="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Filtro rápido por pílulas de locais */}
        {orderedLocations.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedLocFilters([])}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                selectedLocFilters.length === 0
                  ? 'border-emerald-700 bg-emerald-700 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CalendarDays className="h-3 w-3" />
              Todos os locais ({orderedLocations.length})
            </button>

            {orderedLocations.map((loc) => {
              const active = selectedLocFilters.some(
                (l) => l.toLowerCase() === loc.toLowerCase()
              );
              const theme = getLocationColorTheme(loc, allAvailableLocationTags);
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => toggleLocationFilter(loc)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${theme.badge} ${
                    active
                      ? 'ring-2 ring-emerald-600 shadow-2xs'
                      : selectedLocFilters.length > 0
                        ? 'opacity-55 hover:opacity-100'
                        : 'opacity-90 hover:opacity-100'
                  }`}
                >
                  {active ? (
                    <Check className="h-3 w-3 text-emerald-700 shrink-0" />
                  ) : (
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`}
                    />
                  )}
                  <span>{loc}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Card com a tabela unificada */}
      {orderedLocations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 space-y-2">
          <p>Nenhum local/sala cadastrado na escola ainda.</p>
          {onJumpToLocationView && (
            <button
              type="button"
              onClick={onJumpToLocationView}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Cadastrar locais na aba Por Local
            </button>
          )}
        </div>
      ) : visibleLocations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 space-y-2">
          <p>Nenhum local corresponde ao filtro atual.</p>
          <button
            type="button"
            onClick={() => {
              setSearchLoc('');
              setSelectedLocFilters([]);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Limpar filtros de local
          </button>
        </div>
      ) : (
        <div
          data-image-capture
          className="rounded-2xl border border-slate-200 bg-white shadow-sm print-card print-scope-target print-avoid-break"
        >
          {/* Cabeçalho sticky da tabela única */}
          <div className="sticky top-16 z-20 rounded-t-2xl px-5 py-3.5 border-b border-emerald-200 bg-emerald-50/90 text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print-sticky-reset">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-emerald-600 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold">
                  {orientation === 'by_time'
                    ? 'Locais Livres por Horário e Dia'
                    : 'Janelas Livres de Todos os Locais (Segunda a Sexta)'}
                </h3>
                <span className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                  {summaryStats.totalLocations}{' '}
                  {summaryStats.totalLocations === 1 ? 'local' : 'locais'}
                </span>
                {summaryStats.totallyFreeCount > 0 && (
                  <span className="rounded-full border border-emerald-300 bg-emerald-100/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                    {summaryStats.totallyFreeCount}{' '}
                    {summaryStats.totallyFreeCount === 1
                      ? 'sem nenhuma aula marcada'
                      : 'sem aulas marcadas'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-900/80">
                {orientation === 'by_time'
                  ? 'Cada célula mostra somente os locais 100% desocupados naquele horário (em todos os segmentos). Clique em um local para alocar um professor.'
                  : 'Cada linha reúne todas as janelas contínuas livres de cada local nos turnos da manhã (08:00–13:00) e tarde (13:30–18:00).'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              <GridImageActions
                title="Locais Livres da Escola — Tabela Unificada"
                fileBaseName="locais-livres-escola"
                compact
                printLabel="Imprimir Tabela"
              />
              {historyControls}
            </div>
          </div>

          {orientation === 'by_time' ? (
            <div className="overflow-x-auto rounded-b-2xl print-scroll-reset">
              <table className="w-full table-fixed border-collapse min-w-[780px] print-table">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[132px] sm:w-[144px]">
                      Horário
                    </th>
                    {DAYS.map((d) => (
                      <th
                        key={d.key}
                        className="py-2.5 px-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600"
                      >
                        {d.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {timeRowsByPeriod.map((periodGroup) => {
                    const filteredRows = hideFullRows
                      ? periodGroup.rows.filter((row) =>
                          DAYS.some(
                            (d) =>
                              row.entries.some((e) =>
                                isSlotAllowedOnDay(e.slot, d.key)
                              ) &&
                              visibleLocations.some((loc) =>
                                isLocationFreeInRange(
                                  loc,
                                  d.key,
                                  row.startMinutes,
                                  row.endMinutes
                                )
                              )
                          )
                        )
                      : periodGroup.rows;

                    if (filteredRows.length === 0) return null;

                    return (
                      <FragmentGroup key={periodGroup.key}>
                        <tr className="bg-slate-100/85 border-y border-slate-200/80">
                          <td colSpan={DAYS.length + 1} className="py-1.5 px-3">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                              {periodGroup.key === 'manha' ? (
                                <>
                                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                                  {periodGroup.label}
                                </>
                              ) : (
                                <>
                                  <Sunset className="h-3.5 w-3.5 text-orange-500" />
                                  {periodGroup.label}
                                </>
                              )}
                            </span>
                          </td>
                        </tr>
                        {filteredRows.map((row) => (
                          <tr
                            key={row.key}
                            className="hover:bg-slate-50/50 transition-colors"
                          >
                            <td className="py-2 px-3 align-top border-r border-slate-100">
                              <div className="text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                                {row.label}
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {row.entries.map(({ segment, slot }) => (
                                  <span
                                    key={`${segment.key}-${slot.id}`}
                                    title={
                                      slot.note
                                        ? `${segment.name} — ${slot.note}`
                                        : segment.name
                                    }
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold border ${segment.badgeClasses}`}
                                  >
                                    {segment.shortName}
                                  </span>
                                ))}
                              </div>
                            </td>

                            {DAYS.map((day) => {
                              const allowedEntries = row.entries.filter((e) =>
                                isSlotAllowedOnDay(e.slot, day.key)
                              );
                              if (allowedEntries.length === 0) {
                                return (
                                  <td
                                    key={day.key}
                                    className="py-1.5 px-1.5 align-top bg-slate-50/70"
                                  >
                                    <div className="flex h-11 items-center justify-center rounded-xl border border-dashed border-slate-200 text-slate-400 text-[11px] gap-1">
                                      <Lock className="h-3 w-3" />
                                      <span>Só quarta</span>
                                    </div>
                                  </td>
                                );
                              }

                              const freeLocs = visibleLocations.filter((loc) =>
                                isLocationFreeInRange(
                                  loc,
                                  day.key,
                                  row.startMinutes,
                                  row.endMinutes
                                )
                              );
                              const allSelectedAreFree =
                                freeLocs.length === visibleLocations.length &&
                                visibleLocations.length > 0;
                              const primaryEntry = allowedEntries[0];

                              return (
                                <td
                                  key={day.key}
                                  className="py-1.5 px-1.5 align-top"
                                >
                                  <div
                                    className={`w-full min-h-[48px] rounded-xl border p-1.5 transition ${
                                      freeLocs.length === 0
                                        ? 'border-rose-200 bg-rose-50/50'
                                        : allSelectedAreFree
                                          ? 'border-emerald-300 bg-emerald-50/60'
                                          : 'border-emerald-200/90 bg-white'
                                    }`}
                                  >
                                    {freeLocs.length === 0 ? (
                                      <div className="flex h-9 items-center justify-center text-[11px] font-medium text-rose-700">
                                        Todos ocupados
                                      </div>
                                    ) : (
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                                            <Check className="h-2.5 w-2.5" />
                                            {freeLocs.length}{' '}
                                            {freeLocs.length === 1
                                              ? 'livre'
                                              : 'livres'}
                                          </span>
                                          {allSelectedAreFree && (
                                            <span className="text-[9px] font-semibold text-emerald-700">
                                              100% livre
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                          {freeLocs.map((loc) => {
                                            const lTheme =
                                              getLocationColorTheme(
                                                loc,
                                                allAvailableLocationTags
                                              );
                                            return (
                                              <button
                                                key={loc}
                                                type="button"
                                                onClick={() =>
                                                  onOpenCellModal(
                                                    primaryEntry.segment.key,
                                                    day.key,
                                                    primaryEntry.slot.id,
                                                    loc,
                                                    undefined,
                                                    { useFilters: true }
                                                  )
                                                }
                                                title={`${loc} está LIVRE em ${day.label} (${row.label}). Clique para alocar professor neste horário.`}
                                                className={`inline-flex items-center gap-1 max-w-full truncate rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold transition hover:brightness-95 cursor-pointer print-chip ${lTheme.badge}`}
                                              >
                                                <span
                                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${lTheme.dot}`}
                                                />
                                                <span className="truncate">
                                                  {loc}
                                                </span>
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </FragmentGroup>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Modo Matriz: Todos os Locais × Segunda a Sexta numa mesma tabela */
            <div className="overflow-x-auto rounded-b-2xl print-scroll-reset">
              <table className="w-full table-fixed border-collapse min-w-[780px] print-table">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[160px] sm:w-[180px]">
                      Local da Escola
                    </th>
                    {DAYS.map((d) => (
                      <th
                        key={d.key}
                        className="py-2.5 px-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600"
                      >
                        {d.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLocations.map((loc) => {
                    const lTheme = getLocationColorTheme(
                      loc,
                      allAvailableLocationTags
                    );
                    const byDay = busyByLocationAndDay.get(loc.toLowerCase());

                    return (
                      <tr
                        key={loc}
                        className="hover:bg-slate-50/50 transition-colors"
                      >
                        <td className="py-2.5 px-3 align-top border-r border-slate-100">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-bold ${lTheme.badge}`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${lTheme.dot}`}
                            />
                            <span className="truncate">{loc}</span>
                          </span>
                        </td>

                        {DAYS.map((day) => {
                          const dayBusy = byDay?.[day.key] ?? [];
                          const bandResults = activeShiftBands.map((band) => {
                            const freeWindows = computeFreeWindowsForBand(
                              dayBusy,
                              band.startMin,
                              band.endMin
                            );
                            const isFullShiftFree =
                              freeWindows.length === 1 &&
                              freeWindows[0].startMinutes === band.startMin &&
                              freeWindows[0].endMinutes === band.endMin;
                            return { band, freeWindows, isFullShiftFree };
                          });

                          const totalWindowsCount = bandResults.reduce(
                            (sum, r) => sum + r.freeWindows.length,
                            0
                          );
                          const allBandsFullFree = bandResults.every(
                            (r) => r.isFullShiftFree
                          );

                          return (
                            <td key={day.key} className="py-2 px-2 align-top">
                              <div
                                className={`min-h-[54px] rounded-xl border p-2 space-y-1.5 ${
                                  totalWindowsCount === 0
                                    ? 'border-rose-200 bg-rose-50/50'
                                    : allBandsFullFree
                                      ? 'border-emerald-300 bg-emerald-50/60'
                                      : 'border-slate-200 bg-white'
                                }`}
                              >
                                {totalWindowsCount === 0 ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                                    Sem horário livre
                                  </span>
                                ) : allBandsFullFree ? (
                                  <div className="space-y-1">
                                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-900">
                                      <Check className="h-3 w-3 shrink-0" />
                                      {activeShiftBands.length === 2
                                        ? 'Livre o dia todo'
                                        : 'Turno todo livre'}
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                      {bandResults.map(({ band }) => (
                                        <span
                                          key={band.key}
                                          className="rounded border border-emerald-200 bg-white px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-emerald-800"
                                        >
                                          {formatMinutesLabel(band.startMin)}–
                                          {formatMinutesLabel(band.endMin)}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {bandResults.map(
                                      ({ band, freeWindows, isFullShiftFree }) => (
                                        <div
                                          key={band.key}
                                          className="space-y-0.5"
                                        >
                                          <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                                            {band.key === 'manha' ? (
                                              <Sun className="h-2.5 w-2.5 text-amber-500" />
                                            ) : (
                                              <Sunset className="h-2.5 w-2.5 text-orange-500" />
                                            )}
                                            <span>
                                              {band.key === 'manha'
                                                ? 'Manhã'
                                                : 'Tarde'}
                                            </span>
                                          </div>
                                          {freeWindows.length === 0 ? (
                                            <span className="inline-block text-[10px] text-rose-600 font-medium">
                                              Ocupado
                                            </span>
                                          ) : isFullShiftFree ? (
                                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 tabular-nums">
                                              <Check className="h-2.5 w-2.5" />
                                              {formatMinutesLabel(band.startMin)}
                                              –{formatMinutesLabel(band.endMin)}{' '}
                                              (livre)
                                            </span>
                                          ) : (
                                            <div className="flex flex-wrap gap-1">
                                              {freeWindows.map((w, idx) => (
                                                <span
                                                  key={idx}
                                                  className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 tabular-nums"
                                                >
                                                  {formatMinutesLabel(
                                                    w.startMinutes
                                                  )}
                                                  –
                                                  {formatMinutesLabel(
                                                    w.endMinutes
                                                  )}
                                                </span>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FragmentGroup({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
