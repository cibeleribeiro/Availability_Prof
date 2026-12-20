import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  Check,
  Edit3,
  FileSpreadsheet,
  GripVertical,
  Layers,
  Lock,
  MapPin,
  Plus,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Sunset,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  DAYS,
  SEGMENTS,
  SEGMENT_LIST,
  type CellColorMode,
  type CellLabelMode,
  type DayKey,
  type OverlapConflict,
  type SegmentConfig,
  type SegmentKey,
  NO_ROOM_SLOT_VALUE,
  type TeacherRecord,
  type TimeSlot,
  countTotalSlots,
  detectOverlaps,
  detectRoomConflicts,
  findAgrupadaGrupoTimeConflict,
  findTeacherMoveConflict,
  getAllTeacherLocations,
  getCellDisplayLabel,
  getCellOverlaps,
  getEffectiveSlotLocations,
  getExplicitSlotLocation,
  getLocationColorTheme,
  getOriginalAvailability,
  getSlotGroup,
  getSubjectColorTheme,
  getTeacherRoomConflictsForCell,
  groupSlotsByPeriod,
  isNoRoomLocation,
  isSlotAllowedOnDay,
  isSlotExplicitlyWithoutRoom,
  isTeacherModifiedByAdmin,
  slotMatchesAgrupadaGrupoFilter,
  teacherMatchesAgrupadaGrupoFilter,
  teacherSlotMatchesLocation,
} from '../data/schedules';
import {
  exportExcelByLocation,
  exportExcelByTeacher,
} from '../services/exportUtils';
import { GridImageActions } from './GridImageActions';
import { TeacherGroupPicker } from './GroupSiglaPicker';
import { AgrupadaGrupoFilterBar, GroupTagBadge } from './GroupTagBadge';
import { LocationTagPicker } from './LocationTagPicker';

interface HoverCellContext {
  segment: SegmentKey;
  day: DayKey;
  slotId: string;
}

interface LocationDragState {
  locationKey: string;
  teacher: TeacherRecord;
  segment: SegmentKey;
  day: DayKey;
  slotId: string;
  slotLabel: string;
}

export function teacherActsInSegment(t: TeacherRecord, seg: SegmentKey): boolean {
  if (t.segments.includes(seg)) return true;
  const origAv = getOriginalAvailability(t);
  return DAYS.some(
    (d) =>
      (t.availability[seg]?.[d.key]?.length ?? 0) > 0 ||
      (origAv[seg]?.[d.key]?.length ?? 0) > 0
  );
}

export interface OpenCellModalOptions {
  focusTeacherId?: string;
  locationKeyFilter?: string;
  locationKeysFilter?: string[];
  useFilters?: boolean;
}

interface AdminByTeacherViewProps {
  teachers: TeacherRecord[];
  selectedTeacherId: string;
  onSelectTeacherId: (id: string) => void;
  segmentFilter?: SegmentKey | 'all';
  onChangeSegmentFilter?: (segment: SegmentKey | 'all') => void;
  availableAgrupadas?: string[];
  availableGrupos?: string[];
  selectedAgrupadas?: string[];
  selectedGrupos?: string[];
  onChangeSelectedAgrupadas?: (next: string[]) => void;
  onChangeSelectedGrupos?: (next: string[]) => void;
  onRenameAgrupada?: (oldAgrupada: string, newAgrupada: string) => Promise<void> | void;
  onDeleteAgrupada?: (agrupada: string) => Promise<void> | void;
  onRenameGrupo?: (oldGrupo: string, newGrupo: string) => Promise<void> | void;
  onDeleteGrupo?: (grupo: string) => Promise<void> | void;
  allAvailableLocationTags: string[];
  activeGroupSiglas: string[];
  cellLabelMode: CellLabelMode;
  cellColorMode: CellColorMode;
  onChangeTeacherLocations: (teacher: TeacherRecord, nextTags: string[]) => Promise<void> | void;
  onCreateLocationTag: (tag: string) => Promise<void> | void;
  onRenameLocationTag?: (oldTag: string, newTag: string) => Promise<void> | void;
  onDeleteLocationTag?: (tag: string) => Promise<void> | void;
  onSetTeacherSlotLocation?: (
    teacher: TeacherRecord,
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    locationName: string
  ) => Promise<void> | void;
  onAddTeacherSlotWithLocation?: (
    teacher: TeacherRecord,
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    locationName: string
  ) => Promise<void> | void;
  onChangeTeacherGroups: (teacher: TeacherRecord, nextGroups: string[]) => Promise<void> | void;
  onCreateGroupSigla: (sigla: string) => Promise<void> | void;
  onRenameGroupSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteGroupSigla?: (sigla: string) => Promise<void> | void;
  onOpenCellModal: (
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    preferredLocation?: string,
    preferredTeacherId?: string,
    options?: OpenCellModalOptions
  ) => void;
  onOpenTeacherModal: (teacherId: string) => void;
  onResetTeacher: (teacher: TeacherRecord) => void;
  onHoverTeacher: (
    teacher: TeacherRecord,
    e: React.MouseEvent<HTMLElement>,
    groupSigla?: string,
    cellContext?: HoverCellContext
  ) => void;
  onLeaveTeacher: () => void;
  historyControls?: ReactNode;
}

export function AdminByTeacherView({
  teachers,
  selectedTeacherId,
  onSelectTeacherId,
  segmentFilter: controlledSegmentFilter,
  onChangeSegmentFilter,
  availableAgrupadas = [],
  availableGrupos = [],
  selectedAgrupadas: controlledAgrupadas,
  selectedGrupos: controlledGrupos,
  onChangeSelectedAgrupadas,
  onChangeSelectedGrupos,
  onRenameAgrupada,
  onDeleteAgrupada,
  onRenameGrupo,
  onDeleteGrupo,
  allAvailableLocationTags,
  activeGroupSiglas,
  cellLabelMode,
  cellColorMode,
  onChangeTeacherLocations,
  onCreateLocationTag,
  onRenameLocationTag,
  onDeleteLocationTag,
  onSetTeacherSlotLocation,
  onAddTeacherSlotWithLocation,
  onChangeTeacherGroups,
  onCreateGroupSigla,
  onRenameGroupSigla,
  onDeleteGroupSigla,
  onOpenCellModal,
  onOpenTeacherModal,
  onResetTeacher,
  onHoverTeacher,
  onLeaveTeacher,
  historyControls,
}: AdminByTeacherViewProps) {
  const [internalSegmentFilter, setInternalSegmentFilter] = useState<SegmentKey | 'all'>('all');
  const activeSegmentFilter = controlledSegmentFilter ?? internalSegmentFilter;
  const setActiveSegmentFilter = (next: SegmentKey | 'all') => {
    if (onChangeSegmentFilter) {
      onChangeSegmentFilter(next);
    } else {
      setInternalSegmentFilter(next);
    }
    if (next !== 'all') {
      setQuickSeg(next);
    }
  };

  const [internalAgrupadas, setInternalAgrupadas] = useState<string[]>([]);
  const [internalGrupos, setInternalGrupos] = useState<string[]>([]);
  const activeAgrupadas = controlledAgrupadas ?? internalAgrupadas;
  const activeGrupos = controlledGrupos ?? internalGrupos;
  const handleAgrupadasChange = onChangeSelectedAgrupadas ?? setInternalAgrupadas;
  const handleGruposChange = onChangeSelectedGrupos ?? setInternalGrupos;
  const hasGroupFilter = activeAgrupadas.length > 0 || activeGrupos.length > 0;

  const [onlyActiveRows, setOnlyActiveRows] = useState(false);
  const [showAllSegments, setShowAllSegments] = useState(false);
  const [editingLocations, setEditingLocations] = useState(false);
  const [editingGroups, setEditingGroups] = useState(false);
  const [focusGroupTag, setFocusGroupTag] = useState<string | null>(null);
  const [quickSeg, setQuickSeg] = useState<SegmentKey>('infantil');
  const [quickDay, setQuickDay] = useState<DayKey>('seg');
  const [quickSlotId, setQuickSlotId] = useState<string>('');
  const [quickRoom, setQuickRoom] = useState<string>('');
  const [pendingNewRoomTarget, setPendingNewRoomTarget] = useState<{
    mode: 'quick' | 'set' | 'add';
    seg?: SegmentKey;
    day?: DayKey;
    slotId?: string;
    label?: string;
  } | null>(null);
  const [pendingNewRoomName, setPendingNewRoomName] = useState('');

  const sortedTeachers = useMemo(
    () => [...teachers].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [teachers]
  );

  const segmentCounts = useMemo(
    () => ({
      all: sortedTeachers.length,
      infantil: sortedTeachers.filter((t) => teacherActsInSegment(t, 'infantil')).length,
      fund1: sortedTeachers.filter((t) => teacherActsInSegment(t, 'fund1')).length,
      fund2: sortedTeachers.filter((t) => teacherActsInSegment(t, 'fund2')).length,
    }),
    [sortedTeachers]
  );

  const filteredSortedTeachers = useMemo(() => {
    return sortedTeachers.filter((t) => {
      if (activeSegmentFilter !== 'all' && !teacherActsInSegment(t, activeSegmentFilter)) {
        return false;
      }
      if (
        hasGroupFilter &&
        !teacherMatchesAgrupadaGrupoFilter(t, activeAgrupadas, activeGrupos)
      ) {
        return false;
      }
      return true;
    });
  }, [sortedTeachers, activeSegmentFilter, hasGroupFilter, activeAgrupadas, activeGrupos]);

  const allRoomConflicts = useMemo(
    () => detectRoomConflicts(teachers),
    [teachers]
  );

  const activeTeacher = useMemo(() => {
    if (filteredSortedTeachers.length === 0) return null;
    return (
      filteredSortedTeachers.find((t) => t.id === selectedTeacherId) ??
      filteredSortedTeachers[0]
    );
  }, [filteredSortedTeachers, selectedTeacherId]);

  const segmentFilterBar = (
    <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100 no-print">
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
        Segmento:
      </span>
      {(['all', 'infantil', 'fund1', 'fund2'] as const).map((key) => {
        const isActive = activeSegmentFilter === key;
        const segCfg = key === 'all' ? null : SEGMENTS[key];
        const label = key === 'all' ? 'Todos os segmentos' : segCfg!.name;
        const count = segmentCounts[key];
        const onBgDarkText = segCfg?.accentOnBg === 'text-slate-950';
        return (
          <button
            key={key}
            type="button"
            onClick={() => setActiveSegmentFilter(key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              isActive
                ? segCfg
                  ? `${segCfg.accentBg} ${segCfg.accentOnBg} shadow-2xs`
                  : 'bg-slate-900 text-white shadow-2xs'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {segCfg && !isActive && (
              <span className={`h-2 w-2 rounded-full shrink-0 ${segCfg.accentBg}`} />
            )}
            <span>{label}</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold leading-tight ${
                isActive
                  ? onBgDarkText
                    ? 'bg-slate-950/15 text-slate-950'
                    : 'bg-white/20 text-white'
                  : 'bg-slate-200/80 text-slate-700'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );

  const agrupadaGrupoBar =
    availableAgrupadas.length > 0 || availableGrupos.length > 0 || hasGroupFilter ? (
      <div className="pb-3 border-b border-slate-100 no-print">
        <AgrupadaGrupoFilterBar
          availableAgrupadas={availableAgrupadas}
          availableGrupos={availableGrupos}
          selectedAgrupadas={activeAgrupadas}
          selectedGrupos={activeGrupos}
          onChangeSelectedAgrupadas={handleAgrupadasChange}
          onChangeSelectedGrupos={handleGruposChange}
          onRenameAgrupada={onRenameAgrupada}
          onDeleteAgrupada={onDeleteAgrupada}
          onRenameGrupo={onRenameGrupo}
          onDeleteGrupo={onDeleteGrupo}
        />
      </div>
    ) : null;

  if (sortedTeachers.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Nenhum professor cadastrado ainda para visualizar horários individuais.
      </div>
    );
  }

  if (!activeTeacher) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
          {segmentFilterBar}
          {agrupadaGrupoBar}
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-sm text-slate-500">
            Nenhum professor encontrado para os filtros selecionados. Ajuste o segmento, agrupada ou grupo acima.
          </div>
        </div>
      </div>
    );
  }

  const tLocations = activeTeacher.locations ?? [];
  const tGroups = activeTeacher.groups ?? [];
  const primaryTheme =
    tLocations.length > 0
      ? getLocationColorTheme(tLocations[0], allAvailableLocationTags)
      : null;
  const origAv = getOriginalAvailability(activeTeacher);
  const modified = isTeacherModifiedByAdmin(activeTeacher);

  // Segmentos a exibir: quando um segmento específico é filtrado, mostra APENAS ele;
  // em "Todos os segmentos", mostra os do professor (ou todos os 3 se showAllSegments estiver marcado)
  const teacherOwnSegments = SEGMENT_LIST.filter((seg) =>
    teacherActsInSegment(activeTeacher, seg.key)
  );
  const visibleSegments =
    activeSegmentFilter !== 'all'
      ? [SEGMENTS[activeSegmentFilter]]
      : showAllSegments || teacherOwnSegments.length === 0
        ? SEGMENT_LIST
        : teacherOwnSegments;

  const visibleSegmentKeys = visibleSegments.map((s) => s.key);
  const totalSlots = countTotalSlots(
    activeTeacher.availability,
    activeSegmentFilter !== 'all' ? visibleSegmentKeys : activeTeacher.segments
  );
  const overlaps = detectOverlaps(
    activeTeacher.availability,
    activeTeacher.segments
  );
  const teacherRoomConflicts = allRoomConflicts.filter(
    (c) => c.teacherA.id === activeTeacher.id || c.teacherB.id === activeTeacher.id
  );

  const effectiveQuickSeg = activeSegmentFilter !== 'all' ? activeSegmentFilter : quickSeg;
  const quickAllowedSlots = SEGMENTS[effectiveQuickSeg].slots.filter((s) =>
    isSlotAllowedOnDay(s, quickDay)
  );
  const resolvedQuickSlotId = quickAllowedSlots.some((s) => s.id === quickSlotId)
    ? quickSlotId
    : (quickAllowedSlots[0]?.id ?? '');

  return (
    <div className="space-y-4" data-teacher-capture>
      {/* Seletor do professor + filtro por segmento */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3 print-card">
        {segmentFilterBar}
        {agrupadaGrupoBar}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
          <div className="flex-1 max-w-xl">
            <label
              htmlFor="select-teacher-view"
              className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5"
            >
              <User className="h-3.5 w-3.5 text-indigo-600" />
              {activeSegmentFilter === 'all'
                ? `Visualizar horários apenas do professor selecionado (${filteredSortedTeachers.length})`
                : `Professores de ${SEGMENTS[activeSegmentFilter].name} (${filteredSortedTeachers.length})`}
            </label>
            <select
              id="select-teacher-view"
              value={activeTeacher.id}
              onChange={(e) => onSelectTeacherId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              {filteredSortedTeachers.map((t) => {
                const locs = (t.locations ?? []).join(', ');
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} — {t.subjects}
                    {locs ? ` • [${locs}]` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyActiveRows}
                onChange={(e) => setOnlyActiveRows(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Mostrar só faixas com aula</span>
            </label>
            {activeSegmentFilter === 'all' && (
              <label
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-900 cursor-pointer select-none"
                title="Exibe Educação Infantil, Fundamental I e Fundamental II ao mesmo tempo para colocar aulas em qualquer horário"
              >
                <input
                  type="checkbox"
                  checked={showAllSegments}
                  onChange={(e) => setShowAllSegments(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Exibir os 3 segmentos</span>
              </label>
            )}
            <GridImageActions
              title={`${activeTeacher.name} — Grade Completa`}
              fileBaseName={`grade-prof-${activeTeacher.name}`}
              getTargetElement={(el) => el.closest('[data-teacher-capture]')}
              printLabel="Imprimir Grade"
            />
            <button
              type="button"
              onClick={() =>
                exportExcelByTeacher(teachers, { teacherId: activeTeacher.id })
              }
              title={`Baixar planilha Excel apenas com os horários de ${activeTeacher.name}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer shadow-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Exportar Excel (este prof.)
            </button>
            <button
              type="button"
              onClick={() => onOpenTeacherModal(activeTeacher.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-xs"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Movimentar / Editar grade
            </button>
            {modified && (
              <button
                type="button"
                onClick={() => onResetTeacher(activeTeacher)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Resetar original
              </button>
            )}
          </div>
        </div>

        {/* Resumo colorido do professor selecionado */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 print:border-t-0 print:pt-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              onMouseEnter={(e) => onHoverTeacher(activeTeacher, e)}
              onMouseLeave={onLeaveTeacher}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-bold cursor-default ${
                primaryTheme
                  ? primaryTheme.badge
                  : 'border-slate-200 bg-slate-100 text-slate-900'
              }`}
            >
              {primaryTheme && (
                <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${primaryTheme.dot}`} />
              )}
              {activeTeacher.name}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                getSubjectColorTheme(activeTeacher.subjects).badge
              }`}
            >
              {activeTeacher.subjects}
            </span>
            {tLocations.length > 0 ? (
              tLocations.map((loc) => {
                const locTheme = getLocationColorTheme(loc, allAvailableLocationTags);
                return (
                  <span
                    key={loc}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${locTheme.badge}`}
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>{loc}</span>
                    <button
                      type="button"
                      title={`Excluir local "${loc}" de ${activeTeacher.name}`}
                      onClick={() =>
                        onChangeTeacherLocations(
                          activeTeacher,
                          tLocations.filter(
                            (item) => item.toLowerCase() !== loc.toLowerCase()
                          )
                        )
                      }
                      className="ml-0.5 rounded-full p-0.5 hover:bg-black/15 transition cursor-pointer no-print"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })
            ) : (
              <span className="text-xs text-slate-400">Sem local de aula definido</span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingLocations((v) => !v);
                setEditingGroups(false);
              }}
              className={`no-print inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                editingLocations
                  ? 'border-indigo-400 bg-indigo-100 text-indigo-900'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Plus className="h-3 w-3" />
              {editingLocations ? 'Fechar locais' : 'Adicionar local'}
            </button>

            <span className="text-slate-300 hidden sm:inline">|</span>

            {tGroups.length > 0 ? (
              tGroups.map((grp) => (
                <span
                  key={grp}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 pl-2 pr-1 py-0.5 text-[11px] font-bold text-white"
                >
                  <button
                    type="button"
                    title={`Modificar Agrupada / Grupo "${grp}" de ${activeTeacher.name}`}
                    onClick={() => {
                      setFocusGroupTag(grp);
                      setEditingGroups(true);
                      setEditingLocations(false);
                    }}
                    className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Tag className="h-2.5 w-2.5 shrink-0 opacity-75" />
                    <span>{grp}</span>
                  </button>
                  <button
                    type="button"
                    title={`Remover grupo "${grp}" de ${activeTeacher.name}`}
                    onClick={() =>
                      onChangeTeacherGroups(
                        activeTeacher,
                        tGroups.filter(
                          (item) => item.toLowerCase() !== grp.toLowerCase()
                        )
                      )
                    }
                    className="ml-0.5 rounded p-0.5 hover:bg-white/20 transition cursor-pointer no-print"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            ) : (
              <span className="text-xs text-slate-400 no-print">Sem grupo definido</span>
            )}
            <button
              type="button"
              onClick={() => {
                if (editingGroups) {
                  setEditingGroups(false);
                  setFocusGroupTag(null);
                } else {
                  setFocusGroupTag(null);
                  setEditingGroups(true);
                  setEditingLocations(false);
                }
              }}
              className={`no-print inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                editingGroups
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Plus className="h-3 w-3" />
              {editingGroups ? 'Fechar grupos' : 'Editar Agrupada / Grupo'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 font-semibold text-indigo-800">
              {totalSlots} {totalSlots === 1 ? 'aula marcada' : 'aulas marcadas'}
            </span>
            {overlaps.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2.5 py-0.5 font-semibold text-amber-900">
                <AlertTriangle className="h-3 w-3" />
                {overlaps.length}{' '}
                {overlaps.length === 1
                  ? 'sobreposição de horário'
                  : 'sobreposições de horário'}
              </span>
            )}
            {teacherRoomConflicts.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-300 px-2.5 py-0.5 font-semibold text-rose-900">
                <AlertTriangle className="h-3 w-3" />
                {teacherRoomConflicts.length}{' '}
                {teacherRoomConflicts.length === 1
                  ? 'conflito de sala'
                  : 'conflitos de sala'}
              </span>
            )}
          </div>
        </div>

        {/* Painel inline para adicionar ou excluir locais deste professor */}
        {editingLocations && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2 no-print">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-indigo-950">
                Gerenciar locais de aula de {activeTeacher.name}
              </span>
              <button
                type="button"
                onClick={() => setEditingLocations(false)}
                className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                Concluir
              </button>
            </div>
            <LocationTagPicker
              selectedTags={tLocations}
              availableTags={allAvailableLocationTags}
              onChangeTags={(next) => onChangeTeacherLocations(activeTeacher, next)}
              onCreateTag={onCreateLocationTag}
              onRenameCatalogTag={onRenameLocationTag}
              onDeleteCatalogTag={onDeleteLocationTag}
              compact
            />
          </div>
        )}

        {/* Painel inline para escolher ou remover grupos deste professor */}
        {editingGroups && (
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-2 no-print">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-indigo-600" />
                Agrupada e Grupo(s) de {activeTeacher.name} (aplicado automaticamente nas grades)
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingGroups(false);
                  setFocusGroupTag(null);
                }}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Concluir
              </button>
            </div>
            <TeacherGroupPicker
              selectedGroups={tGroups}
              availableSiglas={activeGroupSiglas}
              availableAgrupadas={availableAgrupadas}
              availableGrupos={availableGrupos}
              focusTag={focusGroupTag}
              onChangeGroups={(next) => onChangeTeacherGroups(activeTeacher, next)}
              onCreateSigla={onCreateGroupSigla}
              onRenameCatalogSigla={onRenameGroupSigla}
              onDeleteCatalogSigla={onDeleteGroupSigla}
              compact
            />
          </div>
        )}

        {/* Atalho rápido: colocar aula deste professor em qualquer dia/horário/sala */}
        {onAddTeacherSlotWithLocation && resolvedQuickSlotId && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/55 px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center gap-2 no-print">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-950 shrink-0">
              <MapPin className="h-3.5 w-3.5 text-emerald-700" />
              Colocar aula em horário + sala:
            </span>
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              <select
                aria-label="Segmento para alocar aula"
                value={effectiveQuickSeg}
                disabled={activeSegmentFilter !== 'all'}
                onChange={(e) => setQuickSeg(e.target.value as SegmentKey)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-700 focus:border-emerald-500 focus:outline-none"
              >
                {SEGMENT_LIST.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.shortName}
                  </option>
                ))}
              </select>
              <select
                aria-label="Dia para alocar aula"
                value={quickDay}
                onChange={(e) => setQuickDay(e.target.value as DayKey)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                {DAYS.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Horário para alocar aula"
                value={resolvedQuickSlotId}
                onChange={(e) => setQuickSlotId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums focus:border-emerald-500 focus:outline-none"
              >
                {quickAllowedSlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.period === 'tarde' ? ' (Tarde)' : s.period === 'manha' ? ' (Manhã)' : ''}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sala para alocar aula"
                value={quickRoom}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__new__') {
                    setPendingNewRoomName('');
                    setPendingNewRoomTarget({
                      mode: 'quick',
                      label: 'Atalho rápido',
                    });
                    return;
                  }
                  setQuickRoom(val);
                }}
                className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-950 focus:border-emerald-500 focus:outline-none"
              >
                <option value="">
                  Padrão ({tLocations.length > 0 ? tLocations.join(', ') : 'Sem local'})
                </option>
                <option value={NO_ROOM_SLOT_VALUE}>
                  Sem local (não ocupa sala)
                </option>
                {allAvailableLocationTags.map((tag) => (
                  <option key={tag} value={tag}>
                    Sala: {tag}
                  </option>
                ))}
                {quickRoom &&
                  quickRoom !== NO_ROOM_SLOT_VALUE &&
                  !allAvailableLocationTags.some(
                    (tag) => tag.toLowerCase() === quickRoom.toLowerCase()
                  ) && <option value={quickRoom}>Sala: {quickRoom}</option>}
                <option value="__new__">+ Nova sala...</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  void onAddTeacherSlotWithLocation(
                    activeTeacher,
                    effectiveQuickSeg,
                    quickDay,
                    resolvedQuickSlotId,
                    quickRoom || '__default__'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Colocar neste horário
              </button>
            </div>
          </div>
        )}

        {pendingNewRoomTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = pendingNewRoomName.trim().replace(/\s+/g, ' ');
              if (!clean) return;
              const target = pendingNewRoomTarget;
              setPendingNewRoomTarget(null);
              setPendingNewRoomName('');
              if (target.mode === 'quick') {
                await onCreateLocationTag(clean);
                setQuickRoom(clean);
              } else if (
                target.mode === 'set' &&
                target.seg &&
                target.day &&
                target.slotId &&
                onSetTeacherSlotLocation
              ) {
                await onSetTeacherSlotLocation(
                  activeTeacher,
                  target.seg,
                  target.day,
                  target.slotId,
                  clean
                );
              } else if (
                target.mode === 'add' &&
                target.seg &&
                target.day &&
                target.slotId &&
                onAddTeacherSlotWithLocation
              ) {
                await onAddTeacherSlotWithLocation(
                  activeTeacher,
                  target.seg,
                  target.day,
                  target.slotId,
                  clean
                );
              }
            }}
            className="rounded-xl border border-emerald-400 bg-emerald-50 p-3 flex flex-wrap items-center gap-2 no-print shadow-xs"
          >
            <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-emerald-700" />
              Nova sala/local ({pendingNewRoomTarget.label}):
            </span>
            <input
              type="text"
              autoFocus
              value={pendingNewRoomName}
              onChange={(e) => setPendingNewRoomName(e.target.value)}
              placeholder="Ex.: Sala de Artes, Ateliê..."
              className="flex-1 min-w-[180px] rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!pendingNewRoomName.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Criar e aplicar
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingNewRoomTarget(null);
                setPendingNewRoomName('');
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
          </form>
        )}
      </div>

      {/* Grades por segmento apenas deste professor */}
      {visibleSegments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Este professor ainda não possui horários marcados.
        </div>
      ) : (
        visibleSegments.map((seg) => {
          const slotMatchesFilter = (dayKey: DayKey, slotId: string) =>
            (activeTeacher.availability[seg.key]?.[dayKey] ?? []).includes(slotId) &&
            (!hasGroupFilter ||
              slotMatchesAgrupadaGrupoFilter(
                activeTeacher,
                seg.key,
                dayKey,
                slotId,
                activeAgrupadas,
                activeGrupos
              ));

          const slotsToRender = onlyActiveRows
            ? seg.slots.filter((slot) => DAYS.some((d) => slotMatchesFilter(d.key, slot.id)))
            : seg.slots;

          const segCount = DAYS.reduce(
            (sum, d) =>
              sum +
              (activeTeacher.availability[seg.key]?.[d.key] ?? []).filter((id) =>
                slotMatchesFilter(d.key, id)
              ).length,
            0
          );
          const periodGroups = groupSlotsByPeriod(slotsToRender);

          return (
            <div
              key={seg.key}
              data-image-capture
              className="rounded-2xl border border-slate-200 bg-white shadow-sm print-card print-avoid-break"
            >
              <div
                className={`sticky top-16 z-20 rounded-t-2xl px-5 py-3 border-b ${seg.accentBorder} ${seg.accentSoft} flex flex-wrap items-center justify-between gap-2 print-sticky-reset`}
              >
                <div>
                  <h3 className={`text-sm font-bold ${seg.accentText}`}>
                    {activeTeacher.name} — {seg.name}
                  </h3>
                  <p className="text-[11px] text-slate-600 no-print">
                    Clique em qualquer célula para mover, adicionar ou excluir este horário.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <GridImageActions
                    title={`${activeTeacher.name} — ${seg.name}`}
                    fileBaseName={`grade-prof-${activeTeacher.name}-${seg.shortName}`}
                    compact
                    printLabel="Imprimir"
                  />
                  <div className="no-print">{historyControls}</div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${seg.badgeClasses}`}
                  >
                    {segCount} {segCount === 1 ? 'aula' : 'aulas'}
                  </span>
                </div>
              </div>

              {slotsToRender.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 rounded-b-2xl">
                  Nenhuma aula marcada em {seg.name}.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-b-2xl print-scroll-reset">
                  {periodGroups.map((periodGroup, pIdx) => (
                    <div
                      key={periodGroup.key}
                      data-shift-block
                      data-shift-label={
                        periodGroup.label
                          ? `${seg.shortName}-${periodGroup.key}`
                          : seg.shortName
                      }
                      className="print-shift-break"
                    >
                      <table className="w-full table-fixed border-collapse min-w-[660px] print-table">
                        <thead
                          className={
                            pIdx === 0
                              ? 'bg-slate-50 border-b border-slate-200'
                              : 'bg-slate-50 border-b border-slate-200 hidden print-shift-thead'
                          }
                        >
                          <tr>
                            <th className="py-2.5 px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[92px] sm:w-[98px]">
                              Horário
                            </th>
                            {DAYS.map((d) => (
                              <th
                                key={d.key}
                                className="py-2.5 px-2 text-center text-xs font-bold uppercase tracking-wider text-slate-600"
                              >
                                {d.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {periodGroup.label && (
                            <tr className="bg-slate-100/80 border-y border-slate-200/80">
                              <td colSpan={DAYS.length + 1} className="py-1.5 px-2.5">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                  {periodGroup.key === 'manha' ? (
                                    <>
                                      <Sun className="h-3.5 w-3.5 text-amber-500" />
                                      Turno da Manhã
                                    </>
                                  ) : (
                                    <>
                                      <Sunset className="h-3.5 w-3.5 text-orange-500" />
                                      Turno da Tarde
                                      {seg.key === 'fund2' &&
                                        ' (Dia de Dobra – só quarta)'}
                                    </>
                                  )}
                                </span>
                              </td>
                            </tr>
                          )}
                          {periodGroup.slots.map((slot) => (
                            <tr
                              key={slot.id}
                              className={
                                slot.note ? 'bg-indigo-50/20' : 'hover:bg-slate-50/40'
                              }
                            >
                              <td className="py-2 px-2 align-middle">
                                <div className="text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                                  {slot.label}
                                </div>
                                {slot.note && (
                                  <span className="inline-block mt-0.5 rounded bg-indigo-100 px-1 py-0.5 text-[9px] leading-tight font-semibold text-indigo-700">
                                    {slot.note}
                                  </span>
                                )}
                              </td>
                              {DAYS.map((day) => {
                                const allowed = isSlotAllowedOnDay(slot, day.key);
                                if (!allowed) {
                                  return (
                                    <td
                                      key={day.key}
                                      className="py-2 px-2 align-middle bg-slate-50/70"
                                    >
                                      <div className="flex h-11 items-center justify-center rounded-xl border border-dashed border-slate-200 text-slate-400 text-[11px] gap-1">
                                        <Lock className="h-3 w-3" />
                                        <span>Só quarta</span>
                                      </div>
                                    </td>
                                  );
                                }

                                const isActive = slotMatchesFilter(day.key, slot.id);
                                const wasOffered =
                                  !hasGroupFilter &&
                                  (origAv[seg.key]?.[day.key] ?? []).includes(slot.id);
                                const hasOverlap =
                                  isActive &&
                                  getCellOverlaps(overlaps, seg.key, day.key, slot.id)
                                    .length > 0;
                                const cellRoomConflicts = isActive
                                  ? getTeacherRoomConflictsForCell(
                                      allRoomConflicts,
                                      activeTeacher.id,
                                      seg.key,
                                      day.key,
                                      slot.id
                                    )
                                  : [];
                                const hasRoomConflict = cellRoomConflicts.length > 0;

                                const slotGroup = getSlotGroup(
                                  activeTeacher,
                                  seg.key,
                                  day.key,
                                  slot.id
                                );
                                const cellEffectiveLocs = getEffectiveSlotLocations(
                                  activeTeacher,
                                  seg.key,
                                  day.key,
                                  slot.id
                                );
                                const explicitCellLoc = getExplicitSlotLocation(
                                  activeTeacher,
                                  seg.key,
                                  day.key,
                                  slot.id
                                );
                                const explicitNoRoom = isSlotExplicitlyWithoutRoom(
                                  activeTeacher,
                                  seg.key,
                                  day.key,
                                  slot.id
                                );
                                const isCellNoRoom = cellEffectiveLocs.length === 0;
                                const cellLocTheme =
                                  cellEffectiveLocs.length > 0
                                    ? getLocationColorTheme(
                                        cellEffectiveLocs[0],
                                        allAvailableLocationTags
                                      )
                                    : null;
                                const cellChipTheme =
                                  cellColorMode === 'subject'
                                    ? getSubjectColorTheme(activeTeacher.subjects)
                                    : cellLocTheme;

                                return (
                                  <td key={day.key} className="py-2 px-2 align-middle">
                                    <div
                                      onMouseEnter={(e) =>
                                        isActive
                                          ? onHoverTeacher(activeTeacher, e, slotGroup, {
                                              segment: seg.key,
                                              day: day.key,
                                              slotId: slot.id,
                                            })
                                          : undefined
                                      }
                                      onMouseLeave={onLeaveTeacher}
                                      className={`w-full min-h-[48px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition flex flex-col items-center justify-center gap-1 ${
                                        isActive
                                          ? hasRoomConflict
                                            ? 'border-rose-400 bg-rose-50 text-rose-900 ring-2 ring-rose-200'
                                            : hasOverlap
                                              ? 'border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-200'
                                              : isCellNoRoom
                                                ? cellChipTheme
                                                  ? `${cellChipTheme.badge} border-dashed border-amber-400 ring-1 ring-amber-300 shadow-2xs`
                                                  : `${seg.badgeClasses} border-dashed border-amber-400 ring-1 ring-amber-300 shadow-2xs`
                                                : cellChipTheme
                                                  ? `${cellChipTheme.badge} ${!wasOffered ? 'border-dashed' : ''} shadow-2xs`
                                                  : `${seg.badgeClasses} shadow-2xs`
                                          : wasOffered
                                            ? 'border-dashed border-emerald-400 bg-emerald-50/40 text-emerald-700'
                                            : 'border-dashed border-slate-200 bg-white text-slate-300'
                                      }`}
                                    >
                                      {isActive ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onOpenCellModal(
                                                seg.key,
                                                day.key,
                                                slot.id,
                                                undefined,
                                                activeTeacher.id,
                                                { focusTeacherId: activeTeacher.id }
                                              )
                                            }
                                            title={
                                              isCellNoRoom
                                                ? `Disponível em ${day.short} ${slot.label}, mas SEM SALA (não ocupa local, precisa definir)`
                                                : `Clique para detalhes do horário (${day.short} ${slot.label})`
                                            }
                                            className="w-full inline-flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:opacity-85"
                                          >
                                            <span className="inline-flex items-center gap-1 flex-wrap justify-center">
                                              {hasRoomConflict ? (
                                                <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                                              ) : hasOverlap ? (
                                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                              ) : isCellNoRoom ? (
                                                <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                              ) : cellChipTheme ? (
                                                <span
                                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                                    cellColorMode === 'subject' && cellLocTheme
                                                      ? cellLocTheme.dot
                                                      : cellChipTheme.dot
                                                  }`}
                                                />
                                              ) : (
                                                <Check className="h-3.5 w-3.5 shrink-0" />
                                              )}
                                              <span className="print-chip">
                                                {cellLabelMode === 'subject'
                                                  ? getCellDisplayLabel(activeTeacher, 'subject')
                                                  : 'Aula'}
                                              </span>
                                              {slotGroup && (
                                                <GroupTagBadge value={slotGroup} size="sm" />
                                              )}
                                            </span>
                                            {(hasRoomConflict || hasOverlap || isCellNoRoom) && (
                                              <span className="inline-flex flex-wrap items-center justify-center gap-1">
                                                {hasRoomConflict && (
                                                  <span className="rounded bg-rose-600 px-1 py-0.5 text-[9px] font-bold text-white leading-none">
                                                    Conflito sala
                                                  </span>
                                                )}
                                                {hasOverlap && (
                                                  <span className="rounded bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-white leading-none">
                                                    Horário duplo
                                                  </span>
                                                )}
                                                {isCellNoRoom && (
                                                  <span className="rounded bg-amber-200 border border-amber-400 px-1 py-0.5 text-[9px] font-bold text-amber-950 leading-none">
                                                    Sem sala (definir)
                                                  </span>
                                                )}
                                              </span>
                                            )}
                                          </button>
                                          {onSetTeacherSlotLocation ? (
                                            <>
                                              <select
                                                aria-label={`Sala de ${activeTeacher.name} em ${day.short} ${slot.label}`}
                                                value={
                                                  explicitNoRoom
                                                    ? NO_ROOM_SLOT_VALUE
                                                    : explicitCellLoc
                                                }
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  if (val === '__new__') {
                                                    setPendingNewRoomName('');
                                                    setPendingNewRoomTarget({
                                                      mode: 'set',
                                                      seg: seg.key,
                                                      day: day.key,
                                                      slotId: slot.id,
                                                      label: `${day.short} ${slot.label}`,
                                                    });
                                                    return;
                                                  }
                                                  void onSetTeacherSlotLocation(
                                                    activeTeacher,
                                                    seg.key,
                                                    day.key,
                                                    slot.id,
                                                    val
                                                  );
                                                }}
                                                title={
                                                  isCellNoRoom
                                                    ? `Disponível em ${day.short} ${slot.label}, mas sem sala (não ocupa local, precisa ter uma)`
                                                    : explicitCellLoc
                                                      ? `Sala definida especificamente para ${day.short} ${slot.label}: ${explicitCellLoc}`
                                                      : `Escolher sala específica para ${day.short} ${slot.label}`
                                                }
                                                className={`print:hidden max-w-[132px] w-full rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer focus:outline-none ${
                                                  isCellNoRoom
                                                    ? 'border-amber-400 bg-amber-50 text-amber-950 font-bold'
                                                    : explicitCellLoc
                                                      ? 'border-emerald-500 bg-emerald-50/95 text-emerald-950 font-bold'
                                                      : 'border-slate-300/80 bg-white/90 text-slate-700 hover:border-slate-400'
                                                }`}
                                              >
                                                <option value="">
                                                  {(() => {
                                                    const realDefs = (
                                                      activeTeacher.locations ?? []
                                                    ).filter(
                                                      (l) =>
                                                        l.trim() && !isNoRoomLocation(l)
                                                    );
                                                    return realDefs.length > 0
                                                      ? `Padrão (${realDefs.join(', ')})`
                                                      : 'Sem local / Sem sala (definir)';
                                                  })()}
                                                </option>
                                                <option value={NO_ROOM_SLOT_VALUE}>
                                                  Sem local (não ocupa sala)
                                                </option>
                                                {allAvailableLocationTags.map((tag) => (
                                                  <option key={tag} value={tag}>
                                                    {tag}
                                                  </option>
                                                ))}
                                                {explicitCellLoc &&
                                                  !allAvailableLocationTags.some(
                                                    (tag) =>
                                                      tag.toLowerCase() ===
                                                      explicitCellLoc.toLowerCase()
                                                  ) && (
                                                    <option value={explicitCellLoc}>
                                                      {explicitCellLoc}
                                                    </option>
                                                  )}
                                                <option value="__new__">+ Nova sala...</option>
                                              </select>
                                              <span
                                                className={`hidden print:inline-block text-[10px] font-medium truncate max-w-[125px] ${
                                                  isCellNoRoom
                                                    ? 'text-amber-800 font-bold'
                                                    : explicitCellLoc
                                                      ? 'font-bold underline decoration-dotted'
                                                      : 'opacity-85'
                                                }`}
                                              >
                                                {cellEffectiveLocs.length > 0
                                                  ? `${cellEffectiveLocs[0]}${cellEffectiveLocs.length > 1 ? ` +${cellEffectiveLocs.length - 1}` : ''}`
                                                  : 'Sem sala'}
                                              </span>
                                            </>
                                          ) : (
                                            <span
                                              className={`text-[10px] font-medium truncate max-w-[125px] ${
                                                isCellNoRoom
                                                  ? 'text-amber-800 font-bold'
                                                  : explicitCellLoc
                                                    ? 'font-bold underline decoration-dotted'
                                                    : 'opacity-85'
                                              }`}
                                              title={
                                                isCellNoRoom
                                                  ? 'Sem sala vinculada — precisa definir uma sala (não ocupa nenhum local)'
                                                  : explicitCellLoc
                                                    ? `Sala definida especificamente para este horário: ${explicitCellLoc}`
                                                    : `Local padrão: ${cellEffectiveLocs.join(', ')}`
                                              }
                                            >
                                              {cellEffectiveLocs.length > 0
                                                ? `${cellEffectiveLocs[0]}${cellEffectiveLocs.length > 1 ? ` +${cellEffectiveLocs.length - 1}` : ''}`
                                                : 'Sem sala'}
                                            </span>
                                          )}
                                        </>
                                      ) : onAddTeacherSlotWithLocation ? (
                                        <>
                                          <select
                                            aria-label={`Colocar ${activeTeacher.name} em ${day.short} ${slot.label} na sala`}
                                            value=""
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              if (!val) return;
                                              if (val === '__new__') {
                                                setPendingNewRoomName('');
                                                setPendingNewRoomTarget({
                                                  mode: 'add',
                                                  seg: seg.key,
                                                  day: day.key,
                                                  slotId: slot.id,
                                                  label: `${day.short} ${slot.label}`,
                                                });
                                                return;
                                              }
                                              void onAddTeacherSlotWithLocation(
                                                activeTeacher,
                                                seg.key,
                                                day.key,
                                                slot.id,
                                                val
                                              );
                                            }}
                                            title={`Colocar ${activeTeacher.name} neste horário (${day.short} ${slot.label}) escolhendo a sala`}
                                            className={`print:hidden max-w-[132px] w-full rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer focus:outline-none ${
                                              wasOffered
                                                ? 'border-emerald-300 bg-emerald-50/90 text-emerald-800 hover:border-emerald-500'
                                                : 'border-dashed border-slate-300 bg-white/90 text-slate-500 hover:border-indigo-300 hover:text-indigo-700'
                                            }`}
                                          >
                                            <option value="">
                                              {wasOffered
                                                ? 'Oferecido (+ sala)'
                                                : '+ Colocar (sala)'}
                                            </option>
                                            <option value="__default__">
                                              Padrão (
                                              {(activeTeacher.locations ?? []).length > 0
                                                ? activeTeacher.locations!.join(', ')
                                                : 'Sem local'}
                                              )
                                            </option>
                                            <option value={NO_ROOM_SLOT_VALUE}>
                                              Sem local (não ocupa sala)
                                            </option>
                                            {allAvailableLocationTags.map((tag) => (
                                              <option key={tag} value={tag}>
                                                {tag}
                                              </option>
                                            ))}
                                            <option value="__new__">+ Nova sala...</option>
                                          </select>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onOpenCellModal(
                                                seg.key,
                                                day.key,
                                                slot.id,
                                                undefined,
                                                activeTeacher.id
                                              )
                                            }
                                            className="print:hidden text-[9.5px] font-medium text-slate-400 hover:text-indigo-600 cursor-pointer"
                                          >
                                            {wasOffered ? 'Ver detalhes' : 'Detalhes'}
                                          </button>
                                          <span className="hidden print:inline text-[10px] font-medium">
                                            {wasOffered ? 'Oferecido' : '—'}
                                          </span>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onOpenCellModal(
                                              seg.key,
                                              day.key,
                                              slot.id,
                                              undefined,
                                              activeTeacher.id
                                            )
                                          }
                                          className="w-full py-1 text-center cursor-pointer"
                                        >
                                          {wasOffered ? (
                                            <span className="text-[10px] font-medium">
                                              Oferecido
                                            </span>
                                          ) : (
                                            <span className="text-[11px] font-normal">—</span>
                                          )}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

interface TimelineEvent {
  id: string;
  teacher: TeacherRecord;
  segment: SegmentConfig;
  slot: TimeSlot;
  day: DayKey;
  startMinutes: number;
  endMinutes: number;
  groupSigla: string;
  matchedLocations: string[];
  isSlotUnassigned: boolean;
}

interface PositionedTimelineEvent extends TimelineEvent {
  col: number;
  colCount: number;
  isRoomConflict: boolean;
  isTeacherOverlap: boolean;
}

function eventsShareConcreteRoom(a: TimelineEvent, b: TimelineEvent): boolean {
  if (a.isSlotUnassigned || b.isSlotUnassigned) return false;
  return a.matchedLocations.some((la) =>
    b.matchedLocations.some((lb) => lb.toLowerCase() === la.toLowerCase())
  );
}

function layoutDayEvents(
  events: TimelineEvent[],
  detectRoomConflictsFlag: boolean
): PositionedTimelineEvent[] {
  if (events.length === 0) return [];
  const sorted = [...events].sort(
    (a, b) =>
      a.startMinutes - b.startMinutes ||
      b.endMinutes - a.endMinutes ||
      a.teacher.name.localeCompare(b.teacher.name, 'pt-BR')
  );

  // Agrupa eventos em clusters conectados por sobreposição temporal
  const clusters: TimelineEvent[][] = [];
  let currentCluster: TimelineEvent[] = [];
  let clusterMaxEnd = -1;

  for (const ev of sorted) {
    if (currentCluster.length === 0 || ev.startMinutes < clusterMaxEnd) {
      currentCluster.push(ev);
      clusterMaxEnd = Math.max(clusterMaxEnd, ev.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [ev];
      clusterMaxEnd = ev.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedTimelineEvent[] = [];

  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{ ev: TimelineEvent; col: number }> = [];

    for (const ev of cluster) {
      let placedCol = -1;
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= ev.startMinutes) {
          placedCol = c;
          colEnds[c] = ev.endMinutes;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(ev.endMinutes);
      }
      assigned.push({ ev, col: placedCol });
    }

    const colCount = Math.max(1, colEnds.length);
    for (const { ev, col } of assigned) {
      const overlapsDifferentTeacher =
        detectRoomConflictsFlag &&
        cluster.some(
          (other) =>
            other.id !== ev.id &&
            other.teacher.id !== ev.teacher.id &&
            other.startMinutes < ev.endMinutes &&
            ev.startMinutes < other.endMinutes &&
            eventsShareConcreteRoom(ev, other)
        );
      const overlapsSameTeacher = cluster.some(
        (other) =>
          other.id !== ev.id &&
          other.teacher.id === ev.teacher.id &&
          other.startMinutes < ev.endMinutes &&
          ev.startMinutes < other.endMinutes
      );
      positioned.push({
        ...ev,
        col,
        colCount,
        isRoomConflict: overlapsDifferentTeacher,
        isTeacherOverlap: overlapsSameTeacher,
      });
    }
  }

  return positioned;
}

function formatMinutesLabel(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const TIMELINE_BANDS = [
  {
    key: 'manha' as const,
    label: 'Turno da Manhã (08:00 – 13:00)',
    startMin: 8 * 60,
    endMin: 13 * 60,
  },
  {
    key: 'tarde' as const,
    label: 'Turno da Tarde (13:30 – 18:00)',
    startMin: 13 * 60 + 30,
    endMin: 18 * 60,
  },
];

const PX_PER_MIN = 1.65;

function OverlaidLocationTimeline({
  locationKey,
  locationKeys,
  allAvailableLocationTags = [],
  groupTeachers,
  allTeachers,
  isUnassigned,
  showEmptyBands,
  cellLabelMode,
  cellColorMode,
  restrictDragToOriginal,
  showWithoutGroup = true,
  showWithoutRoom = true,
  selectedAgrupadas = [],
  selectedGrupos = [],
  onMoveTeacherSlot,
  onOpenCellModal,
  onHoverTeacher,
  onLeaveTeacher,
}: {
  locationKey: string;
  locationKeys?: string[];
  allAvailableLocationTags?: string[];
  groupTeachers: TeacherRecord[];
  allTeachers: TeacherRecord[];
  isUnassigned: boolean;
  showEmptyBands: boolean;
  cellLabelMode: CellLabelMode;
  cellColorMode: CellColorMode;
  restrictDragToOriginal: boolean;
  showWithoutGroup?: boolean;
  showWithoutRoom?: boolean;
  selectedAgrupadas?: string[];
  selectedGrupos?: string[];
  onMoveTeacherSlot: (
    teacher: TeacherRecord,
    fromSegment: SegmentKey,
    fromDay: DayKey,
    fromSlotId: string,
    toSegment: SegmentKey,
    toDay: DayKey,
    toSlotId: string
  ) => Promise<void> | void;
  onOpenCellModal: (
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    preferredLocation?: string,
    preferredTeacherId?: string,
    options?: OpenCellModalOptions
  ) => void;
  onHoverTeacher: (
    teacher: TeacherRecord,
    e: React.MouseEvent<HTMLElement>,
    groupSigla?: string,
    cellContext?: HoverCellContext
  ) => void;
  onLeaveTeacher: () => void;
}) {
  const [timelineDrag, setTimelineDrag] = useState<LocationDragState | null>(null);
  const [hoverTarget, setHoverTarget] = useState<{
    day: DayKey;
    slot: TimeSlot;
    isOffered: boolean;
  } | null>(null);

  const targetKeys = useMemo(
    () => (locationKeys && locationKeys.length > 0 ? locationKeys : [locationKey]),
    [locationKeys, locationKey]
  );
  const isMultiLocationOverlay = targetKeys.length > 1;

  // Reúne TODAS as aulas de TODOS os segmentos (Infantil + Fund. I + Fund. II) que ocorrem no(s) local(is) selecionado(s)
  const allEvents = useMemo(() => {
    const list: TimelineEvent[] = [];
    for (const t of groupTeachers) {
      for (const seg of SEGMENT_LIST) {
        if (!t.segments.includes(seg.key)) continue;
        for (const day of DAYS) {
          const ids = t.availability[seg.key]?.[day.key] ?? [];
          for (const id of ids) {
            const matchingKeys = targetKeys.filter((lk) =>
              teacherSlotMatchesLocation(t, lk, seg.key, day.key, id)
            );
            if (matchingKeys.length === 0) {
              continue;
            }
            if (
              !showWithoutGroup &&
              !getSlotGroup(t, seg.key, day.key, id).trim()
            ) {
              continue;
            }
            const effLocs = getEffectiveSlotLocations(t, seg.key, day.key, id);
            if (!showWithoutRoom && effLocs.length === 0) {
              continue;
            }
            if (
              !slotMatchesAgrupadaGrupoFilter(
                t,
                seg.key,
                day.key,
                id,
                selectedAgrupadas,
                selectedGrupos
              )
            ) {
              continue;
            }
            const slot = seg.slots.find((s) => s.id === id);
            if (!slot) continue;
            const matchedConcreteLocs = effLocs.filter((loc) =>
              matchingKeys.some(
                (k) => k !== '__none__' && k.toLowerCase() === loc.toLowerCase()
              )
            );
            const isSlotUnassigned =
              matchedConcreteLocs.length === 0 && matchingKeys.includes('__none__');
            list.push({
              id: `${t.id}|${seg.key}|${day.key}|${slot.id}`,
              teacher: t,
              segment: seg,
              slot,
              day: day.key,
              startMinutes: slot.startMinutes,
              endMinutes: slot.endMinutes,
              groupSigla: getSlotGroup(t, seg.key, day.key, slot.id),
              matchedLocations: matchedConcreteLocs,
              isSlotUnassigned,
            });
          }
        }
      }
    }
    return list;
  }, [groupTeachers, targetKeys, selectedAgrupadas, selectedGrupos, showWithoutGroup, showWithoutRoom]);

  const { roomConflictPairs, teacherOverlapPairs } = useMemo(() => {
    let roomPairs = 0;
    let teacherPairs = 0;
    for (const day of DAYS) {
      const dayEvs = allEvents.filter((e) => e.day === day.key);
      for (let i = 0; i < dayEvs.length; i++) {
        for (let j = i + 1; j < dayEvs.length; j++) {
          if (
            dayEvs[i].startMinutes < dayEvs[j].endMinutes &&
            dayEvs[j].startMinutes < dayEvs[i].endMinutes
          ) {
            if (dayEvs[i].teacher.id === dayEvs[j].teacher.id) {
              teacherPairs += 1;
            } else if (!isUnassigned && eventsShareConcreteRoom(dayEvs[i], dayEvs[j])) {
              roomPairs += 1;
            }
          }
        }
      }
    }
    return { roomConflictPairs: roomPairs, teacherOverlapPairs: teacherPairs };
  }, [allEvents, isUnassigned]);

  function getEligibleSlotsForBand(
    drag: LocationDragState,
    day: DayKey,
    band: (typeof TIMELINE_BANDS)[number]
  ): Array<{ slot: TimeSlot; isOffered: boolean }> {
    const origAv = getOriginalAvailability(drag.teacher);
    const results: Array<{ slot: TimeSlot; isOffered: boolean }> = [];
    for (const slot of SEGMENTS[drag.segment].slots) {
      if (slot.startMinutes >= band.endMin || slot.endMinutes <= band.startMin) continue;
      if (!isSlotAllowedOnDay(slot, day)) continue;
      if (drag.day === day && drag.slotId === slot.id) continue;
      if (
        findTeacherMoveConflict(
          drag.teacher.availability,
          drag.segment,
          drag.day,
          drag.slotId,
          drag.segment,
          day,
          slot.id
        ) ||
        findAgrupadaGrupoTimeConflict(
          allTeachers,
          drag.teacher,
          drag.segment,
          day,
          slot.id,
          {
            fromSegment: drag.segment,
            fromDay: drag.day,
            fromSlotId: drag.slotId,
          }
        )
      ) {
        continue;
      }
      const isOffered = (origAv[drag.segment]?.[day] ?? []).includes(slot.id);
      if (restrictDragToOriginal && !isOffered) continue;
      results.push({ slot, isOffered });
    }
    return results;
  }

  function findTargetSlotForDrag(
    day: DayKey,
    band: (typeof TIMELINE_BANDS)[number],
    clientY: number,
    colEl: HTMLElement
  ): { slot: TimeSlot; isOffered: boolean } | null {
    if (!timelineDrag) return null;
    const origAv = getOriginalAvailability(timelineDrag.teacher);
    const allBandSlots = SEGMENTS[timelineDrag.segment].slots.filter(
      (slot) =>
        slot.startMinutes < band.endMin &&
        slot.endMinutes > band.startMin &&
        isSlotAllowedOnDay(slot, day) &&
        !(timelineDrag.day === day && timelineDrag.slotId === slot.id)
    );
    if (allBandSlots.length === 0) return null;
    const rect = colEl.getBoundingClientRect();
    const hoverMin = band.startMin + Math.max(0, clientY - rect.top) / PX_PER_MIN;

    let bestSlot = allBandSlots[0];
    let bestScore = Infinity;
    for (const slot of allBandSlots) {
      const edgeDist =
        hoverMin >= slot.startMinutes && hoverMin <= slot.endMinutes
          ? 0
          : Math.min(
              Math.abs(hoverMin - slot.startMinutes),
              Math.abs(hoverMin - slot.endMinutes)
            );
      const midDist = Math.abs(
        hoverMin - (slot.startMinutes + slot.endMinutes) / 2
      );
      const score = edgeDist * 1000 + midDist;
      if (score < bestScore) {
        bestScore = score;
        bestSlot = slot;
      }
    }

    if (
      findTeacherMoveConflict(
        timelineDrag.teacher.availability,
        timelineDrag.segment,
        timelineDrag.day,
        timelineDrag.slotId,
        timelineDrag.segment,
        day,
        bestSlot.id
      ) ||
      findAgrupadaGrupoTimeConflict(
        allTeachers,
        timelineDrag.teacher,
        timelineDrag.segment,
        day,
        bestSlot.id,
        {
          fromSegment: timelineDrag.segment,
          fromDay: timelineDrag.day,
          fromSlotId: timelineDrag.slotId,
        }
      )
    ) {
      return null;
    }

    const isOffered = (origAv[timelineDrag.segment]?.[day] ?? []).includes(bestSlot.id);
    if (restrictDragToOriginal && !isOffered) {
      return null;
    }
    return { slot: bestSlot, isOffered };
  }

  const visibleBands = TIMELINE_BANDS.filter((band) => {
    if (showEmptyBands) return true;
    if (
      timelineDrag &&
      DAYS.some((d) => getEligibleSlotsForBand(timelineDrag, d.key, band).length > 0)
    ) {
      return true;
    }
    return allEvents.some(
      (ev) => ev.startMinutes < band.endMin && ev.endMinutes > band.startMin
    );
  });

  if (allEvents.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
        {isMultiLocationOverlay
          ? 'Nenhuma aula marcada nos locais selecionados em nenhum segmento.'
          : 'Nenhuma aula marcada para este local em nenhum segmento.'}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-200">
      {/* Barra de legenda dos segmentos sobrepostos + resumo de conflitos */}
      <div className="px-5 py-2.5 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-bold text-slate-700">
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
            Segmentos sobrepostos na linha do tempo:
          </span>
          {SEGMENT_LIST.map((seg) => (
            <span
              key={seg.key}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${seg.badgeClasses}`}
            >
              <span className={`h-2 w-2 rounded-full ${seg.accentBg}`} />
              {seg.shortName}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isUnassigned && roomConflictPairs > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-950">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
              {roomConflictPairs}{' '}
              {roomConflictPairs === 1
                ? 'conflito de sala'
                : 'conflitos de sala'}
            </span>
          )}
          {teacherOverlapPairs > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
              {teacherOverlapPairs}{' '}
              {teacherOverlapPairs === 1
                ? 'sobreposição de professor'
                : 'sobreposições de professor'}
            </span>
          )}
          {(!isUnassigned && roomConflictPairs === 0 && teacherOverlapPairs === 0) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              {isMultiLocationOverlay
                ? 'Sem conflitos na mesma sala'
                : 'Sem conflitos entre segmentos'}
            </span>
          )}
          {!isUnassigned && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-800">
              {isMultiLocationOverlay
                ? 'Faixas em branco = todos os locais selecionados livres'
                : 'Faixas em branco = horário livre neste local'}
            </span>
          )}
        </div>
      </div>

      {timelineDrag && (
        <div className="px-5 py-2 bg-emerald-600 text-white text-xs font-medium flex items-center gap-2 no-print">
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
          <span>
            Movendo <strong>{timelineDrag.teacher.name}</strong> (
            {SEGMENTS[timelineDrag.segment].shortName} {timelineDrag.slotLabel}) — arraste e
            solte no dia e horário desejado
            {restrictDragToOriginal ? ' (apenas ofertas do professor)' : ''}.
          </span>
        </div>
      )}

      {visibleBands.map((band) => {
        const bandHeight = (band.endMin - band.startMin) * PX_PER_MIN;
        const ticks: number[] = [];
        for (let m = band.startMin; m <= band.endMin; m += 30) {
          ticks.push(m);
        }

        return (
          <div
            key={band.key}
            data-shift-block
            data-shift-label={band.key}
            className="print-avoid-break print-shift-break"
          >
            <div className="px-5 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                {band.key === 'manha' ? (
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                ) : (
                  <Sunset className="h-3.5 w-3.5 text-orange-500" />
                )}
                {band.label}
              </span>
              <span className="text-[11px] text-slate-500 no-print">
                Arraste uma aula para mudar de dia/horário ou clique para editar
              </span>
            </div>

            <div className="overflow-x-auto print-scroll-reset">
              <div className="min-w-[780px] print-min-w-0">
                {/* Cabeçalho dos dias */}
                <div className="grid grid-cols-[44px_repeat(5,minmax(0,1fr))] border-b border-slate-200 bg-slate-50">
                  <div className="py-2 px-1 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Hora
                  </div>
                  {DAYS.map((d) => (
                    <div
                      key={d.key}
                      className="py-2 px-2 text-center text-xs font-bold uppercase tracking-wider text-slate-600 border-l border-slate-200"
                    >
                      {d.label}
                    </div>
                  ))}
                </div>

                {/* Corpo da linha do tempo */}
                <div
                  className="grid grid-cols-[44px_repeat(5,minmax(0,1fr))] relative bg-white"
                  style={{ height: `${bandHeight}px` }}
                >
                  {/* Coluna de marcações de hora */}
                  <div className="relative border-r border-slate-200 bg-slate-50/60 select-none">
                    {ticks.map((m) => {
                      const top = (m - band.startMin) * PX_PER_MIN;
                      const isHour = m % 60 === 0;
                      if (m === band.endMin) return null;
                      return (
                        <div
                          key={m}
                          style={{ top: `${top}px` }}
                          className={`absolute left-0 right-0 px-1 -translate-y-1.5 text-right tabular-nums ${
                            isHour
                              ? 'text-[10px] font-bold text-slate-600'
                              : 'text-[9px] font-medium text-slate-400'
                          }`}
                        >
                          {formatMinutesLabel(m)}
                        </div>
                      );
                    })}
                  </div>

                  {/* Colunas de segunda a sexta */}
                  {DAYS.map((day) => {
                    const dayBandEvents = allEvents.filter(
                      (ev) =>
                        ev.day === day.key &&
                        ev.startMinutes < band.endMin &&
                        ev.endMinutes > band.startMin
                    );
                    const positioned = layoutDayEvents(dayBandEvents, !isUnassigned);
                    const offeredSlotsForDrag = timelineDrag
                      ? getEligibleSlotsForBand(timelineDrag, day.key, band).filter(
                          (item) => item.isOffered
                        )
                      : [];
                    const activePreviewHere =
                      timelineDrag &&
                      hoverTarget &&
                      hoverTarget.day === day.key &&
                      hoverTarget.slot.startMinutes < band.endMin &&
                      hoverTarget.slot.endMinutes > band.startMin
                        ? hoverTarget
                        : null;

                    return (
                      <div
                        key={day.key}
                        onDragOver={(e) => {
                          if (!timelineDrag || timelineDrag.locationKey !== locationKey) {
                            return;
                          }
                          const target = findTargetSlotForDrag(
                            day.key,
                            band,
                            e.clientY,
                            e.currentTarget
                          );
                          if (!target) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (
                            !hoverTarget ||
                            hoverTarget.day !== day.key ||
                            hoverTarget.slot.id !== target.slot.id
                          ) {
                            setHoverTarget({ day: day.key, ...target });
                          }
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            if (hoverTarget?.day === day.key) {
                              setHoverTarget(null);
                            }
                          }
                        }}
                        onDrop={async (e) => {
                          if (!timelineDrag || timelineDrag.locationKey !== locationKey) {
                            return;
                          }
                          e.preventDefault();
                          const target = findTargetSlotForDrag(
                            day.key,
                            band,
                            e.clientY,
                            e.currentTarget
                          );
                          const dragSnapshot = timelineDrag;
                          setTimelineDrag(null);
                          setHoverTarget(null);
                          if (!target) return;
                          await onMoveTeacherSlot(
                            dragSnapshot.teacher,
                            dragSnapshot.segment,
                            dragSnapshot.day,
                            dragSnapshot.slotId,
                            dragSnapshot.segment,
                            day.key,
                            target.slot.id
                          );
                        }}
                        className="relative border-l border-slate-200"
                      >
                        {/* Linhas guia a cada 30 min */}
                        {ticks.map((m) => {
                          if (m === band.startMin || m === band.endMin) return null;
                          const top = (m - band.startMin) * PX_PER_MIN;
                          const isHour = m % 60 === 0;
                          return (
                            <div
                              key={m}
                              style={{ top: `${top}px` }}
                              className={`pointer-events-none absolute left-0 right-0 border-t ${
                                isHour
                                  ? 'border-slate-200'
                                  : 'border-dashed border-slate-100'
                              }`}
                            />
                          );
                        })}

                        {/* Guias sutis de horários oferecidos durante o arrasto */}
                        {offeredSlotsForDrag.map(({ slot: cSlot }) => {
                          const cStart = Math.max(cSlot.startMinutes, band.startMin);
                          const cEnd = Math.min(cSlot.endMinutes, band.endMin);
                          const cTop = (cStart - band.startMin) * PX_PER_MIN + 1;
                          const cHeight = Math.max(24, (cEnd - cStart) * PX_PER_MIN - 2);
                          return (
                            <div
                              key={`offer-${cSlot.id}`}
                              style={{ top: `${cTop}px`, height: `${cHeight}px` }}
                              className="pointer-events-none absolute inset-x-1 rounded-lg border border-dashed border-emerald-400/80 bg-emerald-50/45 z-10 flex items-end justify-end p-1"
                            >
                              <span className="text-[8px] font-bold text-emerald-700 bg-white/80 rounded px-1">
                                Oferta {cSlot.label}
                              </span>
                            </div>
                          );
                        })}

                        {/* Prévia exata do horário onde a aula será solta */}
                        {activePreviewHere &&
                          (() => {
                            const pStart = Math.max(
                              activePreviewHere.slot.startMinutes,
                              band.startMin
                            );
                            const pEnd = Math.min(
                              activePreviewHere.slot.endMinutes,
                              band.endMin
                            );
                            const pTop = (pStart - band.startMin) * PX_PER_MIN + 1;
                            const pHeight = Math.max(
                              30,
                              (pEnd - pStart) * PX_PER_MIN - 2
                            );
                            return (
                              <div
                                style={{ top: `${pTop}px`, height: `${pHeight}px` }}
                                className={`pointer-events-none absolute inset-x-1 rounded-lg border-2 z-30 flex flex-col items-center justify-center text-center px-1 shadow-md ${
                                  activePreviewHere.isOffered
                                    ? 'border-emerald-600 bg-emerald-100/95 text-emerald-950'
                                    : 'border-indigo-600 bg-indigo-100/95 text-indigo-950'
                                }`}
                              >
                                <span className="text-[10px] font-extrabold leading-none tabular-nums">
                                  {activePreviewHere.slot.label}
                                </span>
                                <span className="text-[9px] font-bold mt-0.5 leading-none">
                                  {activePreviewHere.isOffered
                                    ? 'Soltar aqui (Oferta)'
                                    : 'Soltar aqui'}
                                </span>
                              </div>
                            );
                          })()}

                        {/* Blocos de aulas posicionados proporcionalmente ao horário real */}
                        {positioned.map((ev) => {
                          const clampedStart = Math.max(ev.startMinutes, band.startMin);
                          const clampedEnd = Math.min(ev.endMinutes, band.endMin);
                          const top = (clampedStart - band.startMin) * PX_PER_MIN + 1;
                          const height = Math.max(
                            36,
                            (clampedEnd - clampedStart) * PX_PER_MIN - 2
                          );
                          const widthPct = 100 / ev.colCount;
                          const leftPct = ev.col * widthPct;
                          const isBeingDragged =
                            timelineDrag &&
                            timelineDrag.locationKey === locationKey &&
                            timelineDrag.teacher.id === ev.teacher.id &&
                            timelineDrag.segment === ev.segment.key &&
                            timelineDrag.day === day.key &&
                            timelineDrag.slotId === ev.slot.id;
                          const displayLabel = getCellDisplayLabel(
                            ev.teacher,
                            cellLabelMode
                          );
                          const primaryLocTheme =
                            ev.matchedLocations.length > 0
                              ? getLocationColorTheme(
                                  ev.matchedLocations[0],
                                  allAvailableLocationTags
                                )
                              : null;

                          return (
                            <button
                              key={ev.id}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                e.stopPropagation();
                                onLeaveTeacher();
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', ev.id);
                                setTimelineDrag({
                                  locationKey,
                                  teacher: ev.teacher,
                                  segment: ev.segment.key,
                                  day: day.key,
                                  slotId: ev.slot.id,
                                  slotLabel: ev.slot.label,
                                });
                              }}
                              onDragEnd={() => {
                                setTimelineDrag(null);
                                setHoverTarget(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onLeaveTeacher();
                                onOpenCellModal(
                                  ev.segment.key,
                                  day.key,
                                  ev.slot.id,
                                  ev.matchedLocations[0] ??
                                    (isUnassigned ? undefined : locationKey),
                                  undefined,
                                  {
                                    focusTeacherId: ev.teacher.id,
                                    locationKeyFilter: isMultiLocationOverlay
                                      ? undefined
                                      : locationKey,
                                    locationKeysFilter: isMultiLocationOverlay
                                      ? targetKeys
                                      : undefined,
                                    useFilters: true,
                                  }
                                );
                              }}
                              onMouseEnter={(e) =>
                                onHoverTeacher(ev.teacher, e, ev.groupSigla, {
                                  segment: ev.segment.key,
                                  day: day.key,
                                  slotId: ev.slot.id,
                                })
                              }
                              onMouseLeave={onLeaveTeacher}
                              style={{
                                top: `${top}px`,
                                height: `${height}px`,
                                left: `calc(${leftPct}% + 2px)`,
                                width: `calc(${widthPct}% - 4px)`,
                              }}
                              title={
                                ev.isRoomConflict && ev.isTeacherOverlap
                                  ? `${ev.teacher.name} (${ev.teacher.subjects}): conflito de sala E sobreposição de horário do professor`
                                  : ev.isRoomConflict
                                    ? `${ev.teacher.name} (${ev.teacher.subjects}): mesma sala ocupada por outro professor neste horário`
                                    : ev.isTeacherOverlap
                                      ? `${ev.teacher.name} (${ev.teacher.subjects}): professor sobreposto no mesmo horário`
                                      : ev.isSlotUnassigned
                                        ? `${ev.teacher.name} (${ev.teacher.subjects}) • ${ev.segment.shortName} ${ev.slot.label} • Sem sala (disponível, precisa ter uma sala — não ocupa local)`
                                        : `${ev.teacher.name} (${ev.teacher.subjects})${ev.matchedLocations.length > 0 ? ` • ${ev.matchedLocations.join(', ')}` : ''} • ${ev.segment.shortName} ${ev.slot.label} • Arraste para mudar de horário`
                              }
                              className={`absolute rounded-lg border px-1.5 py-1 text-left overflow-hidden flex flex-col justify-between transition hover:z-20 hover:shadow-md cursor-grab active:cursor-grabbing ${
                                isBeingDragged ? 'opacity-40' : ''
                              } ${
                                isUnassigned || ev.isSlotUnassigned ? 'border-dashed' : ''
                              } ${
                                ev.isRoomConflict
                                  ? 'border-rose-500 bg-rose-50/95 text-rose-950 ring-2 ring-rose-400/75 shadow-xs'
                                  : ev.isTeacherOverlap
                                    ? 'border-amber-500 bg-amber-50/95 text-amber-950 ring-2 ring-amber-400/70 shadow-xs'
                                    : cellColorMode === 'subject'
                                      ? `${getSubjectColorTheme(ev.teacher.subjects).badge} shadow-2xs hover:brightness-95`
                                      : isMultiLocationOverlay && primaryLocTheme
                                        ? `${primaryLocTheme.badge} shadow-2xs hover:brightness-95`
                                        : `${ev.segment.badgeClasses} shadow-2xs hover:brightness-95`
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 leading-none">
                                <span
                                  className={`rounded px-1 py-0.5 text-[9px] font-bold text-white shrink-0 ${ev.segment.accentBg}`}
                                >
                                  {ev.segment.shortName}
                                </span>
                                <span className="text-[9px] font-bold tabular-nums opacity-85 truncate">
                                  {ev.slot.label}
                                </span>
                                {(isUnassigned || ev.isSlotUnassigned) && (
                                  <span className="rounded bg-amber-200 border border-amber-400 px-1 py-0.2 text-[8px] font-bold text-amber-950 leading-none shrink-0">
                                    Sem sala
                                  </span>
                                )}
                                {(ev.isRoomConflict || ev.isTeacherOverlap) && (
                                  <span className="inline-flex items-center gap-0.5 shrink-0">
                                    {ev.isRoomConflict && (
                                      <AlertTriangle className="h-3 w-3 text-rose-600" />
                                    )}
                                    {ev.isTeacherOverlap && (
                                      <AlertTriangle className="h-3 w-3 text-amber-600" />
                                    )}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 min-w-0 leading-tight mt-0.5">
                                <GripVertical className="h-2.5 w-2.5 opacity-45 shrink-0 no-print" />
                                <span className="text-[11px] font-bold truncate print-chip">
                                  {displayLabel}
                                </span>
                                {ev.groupSigla && (
                                  <GroupTagBadge value={ev.groupSigla} size="xs" />
                                )}
                                {isMultiLocationOverlay &&
                                  ev.matchedLocations.map((loc) => {
                                    const lTheme = getLocationColorTheme(
                                      loc,
                                      allAvailableLocationTags
                                    );
                                    return (
                                      <span
                                        key={loc}
                                        className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[8.5px] font-bold border bg-white/85 shrink-0 ${lTheme.badge}`}
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${lTheme.dot}`}
                                        />
                                        <span className="truncate max-w-[68px]">
                                          {loc}
                                        </span>
                                      </span>
                                    );
                                  })}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface AdminByLocationViewProps {
  teachers: TeacherRecord[];
  availableAgrupadas?: string[];
  availableGrupos?: string[];
  selectedAgrupadas?: string[];
  selectedGrupos?: string[];
  onChangeSelectedAgrupadas?: (next: string[]) => void;
  onChangeSelectedGrupos?: (next: string[]) => void;
  onRenameAgrupada?: (oldAgrupada: string, newAgrupada: string) => Promise<void> | void;
  onDeleteAgrupada?: (agrupada: string) => Promise<void> | void;
  onRenameGrupo?: (oldGrupo: string, newGrupo: string) => Promise<void> | void;
  onDeleteGrupo?: (grupo: string) => Promise<void> | void;
  allAvailableLocationTags: string[];
  cellLabelMode: CellLabelMode;
  cellColorMode: CellColorMode;
  restrictDragToOriginal: boolean;
  onChangeRestrictDragToOriginal: (value: boolean) => void;
  showWithoutGroup?: boolean;
  onChangeShowWithoutGroup?: (value: boolean) => void;
  showWithoutRoom?: boolean;
  onChangeShowWithoutRoom?: (value: boolean) => void;
  onMoveTeacherSlot: (
    teacher: TeacherRecord,
    fromSegment: SegmentKey,
    fromDay: DayKey,
    fromSlotId: string,
    toSegment: SegmentKey,
    toDay: DayKey,
    toSlotId: string
  ) => Promise<void> | void;
  onCreateLocationTag?: (tag: string) => Promise<void> | void;
  onRenameLocationTag?: (oldTag: string, newTag: string) => Promise<void> | void;
  onDeleteLocationTag?: (tag: string) => Promise<void> | void;
  onOpenCellModal: (
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    preferredLocation?: string,
    preferredTeacherId?: string,
    options?: OpenCellModalOptions
  ) => void;
  onSelectTeacherView: (teacherId: string) => void;
  onHoverTeacher: (
    teacher: TeacherRecord,
    e: React.MouseEvent<HTMLElement>,
    groupSigla?: string,
    cellContext?: HoverCellContext
  ) => void;
  onLeaveTeacher: () => void;
  historyControls?: ReactNode;
}

export function AdminByLocationView({
  teachers,
  availableAgrupadas = [],
  availableGrupos = [],
  selectedAgrupadas: controlledAgrupadas,
  selectedGrupos: controlledGrupos,
  onChangeSelectedAgrupadas,
  onChangeSelectedGrupos,
  onRenameAgrupada,
  onDeleteAgrupada,
  onRenameGrupo,
  onDeleteGrupo,
  allAvailableLocationTags,
  cellLabelMode,
  cellColorMode,
  restrictDragToOriginal,
  onChangeRestrictDragToOriginal,
  showWithoutGroup = true,
  onChangeShowWithoutGroup,
  showWithoutRoom = true,
  onChangeShowWithoutRoom,
  onMoveTeacherSlot,
  onCreateLocationTag,
  onRenameLocationTag,
  onDeleteLocationTag,
  onOpenCellModal,
  onSelectTeacherView,
  onHoverTeacher,
  onLeaveTeacher,
  historyControls,
}: AdminByLocationViewProps) {
  const [selectedLocation, setSelectedLocation] = useState<string>('all');
  const [overlayLocationsMode, setOverlayLocationsMode] = useState(false);
  const [selectedOverlayLocations, setSelectedOverlayLocations] = useState<string[]>([]);
  const [segmentScope, setSegmentScope] = useState<SegmentKey | 'all'>('all');
  const [internalAgrupadas, setInternalAgrupadas] = useState<string[]>([]);
  const [internalGrupos, setInternalGrupos] = useState<string[]>([]);
  const activeAgrupadas = controlledAgrupadas ?? internalAgrupadas;
  const activeGrupos = controlledGrupos ?? internalGrupos;
  const handleAgrupadasChange = onChangeSelectedAgrupadas ?? setInternalAgrupadas;
  const handleGruposChange = onChangeSelectedGrupos ?? setInternalGrupos;
  const hasGroupFilter = activeAgrupadas.length > 0 || activeGrupos.length > 0;

  const [overlayAllSegments, setOverlayAllSegments] = useState(false);
  const [mergedOverrideByLoc, setMergedOverrideByLoc] = useState<
    Record<string, boolean>
  >({});
  const [onlyOccupiedRows, setOnlyOccupiedRows] = useState(true);
  const [newLocName, setNewLocName] = useState('');
  const [editingLocKey, setEditingLocKey] = useState<string | null>(null);
  const [editingLocValue, setEditingLocValue] = useState('');
  const [renamingLocBusy, setRenamingLocBusy] = useState(false);
  const [locTableDrag, setLocTableDrag] = useState<LocationDragState | null>(null);
  const [locTableDragOverKey, setLocTableDragOverKey] = useState<string | null>(null);

  function isLocationMerged(locKey: string): boolean {
    const low = locKey.toLowerCase();
    return low in mergedOverrideByLoc
      ? mergedOverrideByLoc[low]
      : overlayAllSegments;
  }

  function setLocationMerged(locKey: string, merged: boolean): void {
    const low = locKey.toLowerCase();
    setMergedOverrideByLoc((prev) => ({ ...prev, [low]: merged }));
  }

  type LocationGroupItem = {
    key: string;
    label: string;
    isUnassigned: boolean;
    teachers: TeacherRecord[];
    totalSlots: number;
    overlayKeys?: string[];
    overlaySubGroups?: LocationGroupItem[];
  };

  // Conta quantos professores e aulas ocorrem especificamente em cada local
  const locationGroups = useMemo(() => {
    const groups: LocationGroupItem[] = [];

    const countLocSlotsForTeacher = (t: TeacherRecord, locKey: string) => {
      let c = 0;
      for (const segKey of t.segments) {
        for (const day of DAYS) {
          for (const slotId of t.availability[segKey]?.[day.key] ?? []) {
            if (
              teacherSlotMatchesLocation(t, locKey, segKey, day.key, slotId) &&
              slotMatchesAgrupadaGrupoFilter(
                t,
                segKey,
                day.key,
                slotId,
                activeAgrupadas,
                activeGrupos
              ) &&
              (showWithoutGroup ||
                getSlotGroup(t, segKey, day.key, slotId).trim().length > 0) &&
              (showWithoutRoom ||
                getEffectiveSlotLocations(t, segKey, day.key, slotId).length > 0)
            ) {
              c += 1;
            }
          }
        }
      }
      return c;
    };

    for (const tag of allAvailableLocationTags) {
      const low = tag.toLowerCase();
      const matched = teachers
        .filter((t) => {
          const hasLoc = getAllTeacherLocations(t).some(
            (l) => l.toLowerCase() === low
          );
          if (!hasLoc) return false;
          if (!hasGroupFilter && showWithoutGroup && showWithoutRoom) return true;
          return countLocSlotsForTeacher(t, tag) > 0;
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      const totalSlots = matched.reduce(
        (sum, t) => sum + countLocSlotsForTeacher(t, tag),
        0
      );
      groups.push({
        key: tag,
        label: tag,
        isUnassigned: false,
        teachers: matched,
        totalSlots,
      });
    }

    const noLocTeachers = teachers
      .filter((t) => {
        const matchesNone =
          getAllTeacherLocations(t).length === 0 ||
          countLocSlotsForTeacher(t, '__none__') > 0;
        if (!matchesNone) return false;
        if (!hasGroupFilter && showWithoutGroup && showWithoutRoom) return true;
        return countLocSlotsForTeacher(t, '__none__') > 0;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (noLocTeachers.length > 0) {
      groups.push({
        key: '__none__',
        label: 'Sem sala (precisa definir)',
        isUnassigned: true,
        teachers: noLocTeachers,
        totalSlots: noLocTeachers.reduce(
          (sum, t) => sum + countLocSlotsForTeacher(t, '__none__'),
          0
        ),
      });
    }

    return groups;
  }, [allAvailableLocationTags, teachers, hasGroupFilter, activeAgrupadas, activeGrupos, showWithoutGroup, showWithoutRoom]);

  const selectedOverlayGroups = useMemo(() => {
    if (!overlayLocationsMode) return [];
    const selectedSet = new Set(
      selectedOverlayLocations.map((k) => k.toLowerCase())
    );
    return locationGroups.filter((g) => selectedSet.has(g.key.toLowerCase()));
  }, [overlayLocationsMode, locationGroups, selectedOverlayLocations]);

  function handleToggleOverlayLocationsMode(): void {
    if (overlayLocationsMode) {
      setOverlayLocationsMode(false);
      return;
    }
    const validExisting = selectedOverlayLocations.filter((k) =>
      locationGroups.some((g) => g.key.toLowerCase() === k.toLowerCase())
    );
    if (validExisting.length === 0) {
      const activePool = locationGroups.filter((g) => g.teachers.length > 0);
      const pool = activePool.length > 0 ? activePool : locationGroups;
      const seedKeys: string[] = [];
      if (selectedLocation !== 'all') {
        const current = locationGroups.find(
          (g) => g.key.toLowerCase() === selectedLocation.toLowerCase()
        );
        if (current) seedKeys.push(current.key);
      }
      for (const g of pool) {
        if (seedKeys.length >= 2) break;
        if (!seedKeys.some((k) => k.toLowerCase() === g.key.toLowerCase())) {
          seedKeys.push(g.key);
        }
      }
      setSelectedOverlayLocations(seedKeys);
    }
    setOverlayLocationsMode(true);
  }

  function toggleOverlayLocationKey(locKey: string): void {
    const low = locKey.toLowerCase();
    setSelectedOverlayLocations((prev) =>
      prev.some((k) => k.toLowerCase() === low)
        ? prev.filter((k) => k.toLowerCase() !== low)
        : [...prev, locKey]
    );
  }

  const displayedGroups = useMemo((): LocationGroupItem[] => {
    if (overlayLocationsMode) {
      if (selectedOverlayGroups.length === 0) return [];
      const overlayKeys = selectedOverlayGroups.map((g) => g.key);
      const teacherMap = new Map<string, TeacherRecord>();
      for (const g of selectedOverlayGroups) {
        for (const t of g.teachers) {
          teacherMap.set(t.id, t);
        }
      }
      const combinedTeachers = Array.from(teacherMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, 'pt-BR')
      );
      let totalSlots = 0;
      for (const t of combinedTeachers) {
        for (const segKey of t.segments) {
          for (const day of DAYS) {
            for (const slotId of t.availability[segKey]?.[day.key] ?? []) {
              if (
                overlayKeys.some((lk) =>
                  teacherSlotMatchesLocation(t, lk, segKey, day.key, slotId)
                ) &&
                slotMatchesAgrupadaGrupoFilter(
                  t,
                  segKey,
                  day.key,
                  slotId,
                  activeAgrupadas,
                  activeGrupos
                ) &&
                (showWithoutGroup ||
                  getSlotGroup(t, segKey, day.key, slotId).trim().length > 0) &&
                (showWithoutRoom ||
                  getEffectiveSlotLocations(t, segKey, day.key, slotId).length > 0)
              ) {
                totalSlots += 1;
              }
            }
          }
        }
      }
      return [
        {
          key: '__overlay__',
          label: selectedOverlayGroups.map((g) => g.label).join(' + '),
          isUnassigned: selectedOverlayGroups.every((g) => g.isUnassigned),
          teachers: combinedTeachers,
          totalSlots,
          overlayKeys,
          overlaySubGroups: selectedOverlayGroups,
        },
      ];
    }

    if (selectedLocation === 'all') {
      if (hasGroupFilter || !showWithoutGroup || !showWithoutRoom) {
        return locationGroups.filter((g) => g.totalSlots > 0);
      }
      // Ao ver todos os locais, exibe primeiro os que possuem professores vinculados
      const active = locationGroups.filter((g) => g.teachers.length > 0);
      return active.length > 0 ? active : locationGroups;
    }
    return locationGroups.filter(
      (g) => g.key.toLowerCase() === selectedLocation.toLowerCase()
    );
  }, [
    overlayLocationsMode,
    selectedOverlayGroups,
    locationGroups,
    selectedLocation,
    hasGroupFilter,
    activeAgrupadas,
    activeGrupos,
    showWithoutGroup,
    showWithoutRoom,
  ]);

  const segmentsToInspect = useMemo(
    () =>
      segmentScope === 'all'
        ? SEGMENT_LIST
        : SEGMENT_LIST.filter((s) => s.key === segmentScope),
    [segmentScope]
  );

  const allRoomConflicts = useMemo(
    () => detectRoomConflicts(teachers),
    [teachers]
  );

  const teacherOverlapsMap = useMemo(() => {
    const map = new Map<string, OverlapConflict[]>();
    for (const t of teachers) {
      map.set(t.id, detectOverlaps(t.availability, t.segments));
    }
    return map;
  }, [teachers]);

  // Detecta conflitos de horário no mesmo local (inclusive sobreposição entre segmentos diferentes)
  function getOverlappingRoomTeachers(
    groupTeachers: TeacherRecord[],
    locationKey: string,
    segmentKey: SegmentKey,
    day: DayKey,
    slotStart: number,
    slotEnd: number,
    exactSlotId: string
  ): Array<{ teacher: TeacherRecord; segmentName: string; slotLabel: string }> {
    const conflicts: Array<{
      teacher: TeacherRecord;
      segmentName: string;
      slotLabel: string;
    }> = [];

    for (const t of groupTeachers) {
      for (const seg of SEGMENT_LIST) {
        if (!t.segments.includes(seg.key)) continue;
        const ids = t.availability[seg.key]?.[day] ?? [];
        for (const id of ids) {
          if (seg.key === segmentKey && id === exactSlotId) continue;
          if (!teacherSlotMatchesLocation(t, locationKey, seg.key, day, id)) {
            continue;
          }
          const otherSlot = seg.slots.find((s) => s.id === id);
          if (!otherSlot) continue;
          if (otherSlot.startMinutes < slotEnd && slotStart < otherSlot.endMinutes) {
            conflicts.push({
              teacher: t,
              segmentName: seg.shortName,
              slotLabel: otherSlot.label,
            });
          }
        }
      }
    }
    return conflicts;
  }

  return (
    <div className="space-y-4">
      {/* Barra de controles: Local + Segmento */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-indigo-600" />
              Horários por Local de Aula (com todos os professores)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Escolha um local específico ou visualize todos os espaços ocupados, reunindo
              todos os professores daquele ambiente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alternador global: Separado por segmento vs Unir todos os segmentos */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setOverlayAllSegments(false);
                  setMergedOverrideByLoc({});
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  !overlayAllSegments
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Por segmento
              </button>
              <button
                type="button"
                onClick={() => {
                  setOverlayAllSegments(true);
                  setSegmentScope('all');
                  setMergedOverrideByLoc({});
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  overlayAllSegments
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Unir todos os segmentos
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleOverlayLocationsMode}
              aria-pressed={overlayLocationsMode}
              title="Sobrepor 2 ou mais locais juntos na mesma grade para comparar horários"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                overlayLocationsMode
                  ? 'border-violet-600 bg-violet-600 text-white shadow-2xs hover:bg-violet-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Sobrepor locais
              {overlayLocationsMode && selectedOverlayGroups.length > 0 && (
                <span className="rounded-full bg-white/25 px-1.5 py-0.2 text-[10px] font-bold tabular-nums">
                  {selectedOverlayGroups.length}
                </span>
              )}
            </button>

            <select
              value={segmentScope}
              onChange={(e) => setSegmentScope(e.target.value as SegmentKey | 'all')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="all">Todos os segmentos</option>
              {SEGMENT_LIST.map((seg) => (
                <option key={seg.key} value={seg.key}>
                  {seg.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyOccupiedRows}
                onChange={(e) => setOnlyOccupiedRows(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                {overlayAllSegments ? 'Ocultar turnos vazios' : 'Ocultar faixas vazias'}
              </span>
            </label>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={restrictDragToOriginal}
                onChange={(e) => onChangeRestrictDragToOriginal(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Restringir arrastar à oferta</span>
            </label>
            {onChangeShowWithoutGroup && (
              <label
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none"
                title="Quando marcado, mostra também disponibilidades de professores que ainda não estão vinculados a nenhuma turma/agrupada ou grupo."
              >
                <input
                  type="checkbox"
                  checked={showWithoutGroup}
                  onChange={(e) => onChangeShowWithoutGroup(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Mostrar sem turma/grupo</span>
              </label>
            )}
            {onChangeShowWithoutRoom && (
              <label
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none"
                title="Quando marcado, mostra também disponibilidades de professores que ainda não possuem sala atribuída."
              >
                <input
                  type="checkbox"
                  checked={showWithoutRoom}
                  onChange={(e) => onChangeShowWithoutRoom(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Mostrar sem sala</span>
              </label>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              disabled={teachers.length === 0}
              title="Imprimir todas as grades de locais visíveis com todas as cores"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer shadow-2xs"
            >
              <Printer className="h-3.5 w-3.5 text-indigo-600" />
              Imprimir Grade
            </button>

            <button
              type="button"
              onClick={() =>
                exportExcelByLocation(teachers, allAvailableLocationTags, {
                  locationTag: selectedLocation,
                  segmentKey: segmentScope,
                  mergeSegments: overlayAllSegments,
                  mergedByLocation: mergedOverrideByLoc,
                })
              }
              disabled={teachers.length === 0}
              title={
                selectedLocation === 'all'
                  ? 'Baixar planilha Excel com uma aba para cada local de aula'
                  : `Baixar planilha Excel apenas do local "${selectedLocation === '__none__' ? 'Sem local definido' : selectedLocation}"`
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer shadow-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {selectedLocation === 'all'
                ? 'Exportar Excel (por Local)'
                : 'Exportar Excel (este local)'}
            </button>
          </div>
        </div>

        {(availableAgrupadas.length > 0 ||
          availableGrupos.length > 0 ||
          hasGroupFilter) && (
          <div className="pt-2 border-t border-slate-100">
            <AgrupadaGrupoFilterBar
              availableAgrupadas={availableAgrupadas}
              availableGrupos={availableGrupos}
              selectedAgrupadas={activeAgrupadas}
              selectedGrupos={activeGrupos}
              onChangeSelectedAgrupadas={handleAgrupadasChange}
              onChangeSelectedGrupos={handleGruposChange}
              onRenameAgrupada={onRenameAgrupada}
              onDeleteAgrupada={onDeleteAgrupada}
              onRenameGrupo={onRenameGrupo}
              onDeleteGrupo={onDeleteGrupo}
            />
          </div>
        )}

        {/* Pílulas clicáveis de cada local com cor exclusiva */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          {overlayLocationsMode ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const activePool = locationGroups.filter((g) => g.teachers.length > 0);
                  const pool = activePool.length > 0 ? activePool : locationGroups;
                  setSelectedOverlayLocations(pool.map((g) => g.key));
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-900 hover:bg-violet-100 transition cursor-pointer"
              >
                <Layers className="h-3 w-3" />
                Selecionar todos ativos
              </button>
              {selectedOverlayLocations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedOverlayLocations([])}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Limpar ({selectedOverlayGroups.length})
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setSelectedLocation('all')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                selectedLocation === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CalendarDays className="h-3 w-3" />
              Todos os locais ativos
            </button>
          )}

          {locationGroups.map((group) => {
            const active = overlayLocationsMode
              ? selectedOverlayLocations.some(
                  (k) => k.toLowerCase() === group.key.toLowerCase()
                )
              : selectedLocation.toLowerCase() === group.key.toLowerCase();
            const theme = group.isUnassigned
              ? {
                  badge: 'bg-slate-100 text-slate-700 border-slate-300',
                  dot: 'bg-slate-400',
                }
              : getLocationColorTheme(group.label, allAvailableLocationTags);

            const isEditingThisLoc =
              !group.isUnassigned &&
              editingLocKey?.toLowerCase() === group.key.toLowerCase();

            if (isEditingThisLoc && onRenameLocationTag) {
              return (
                <form
                  key={group.key}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const clean = editingLocValue.trim().replace(/\s+/g, ' ');
                    if (!clean || renamingLocBusy) return;
                    setRenamingLocBusy(true);
                    try {
                      await onRenameLocationTag(group.label, clean);
                      if (selectedLocation.toLowerCase() === group.key.toLowerCase()) {
                        setSelectedLocation(clean);
                      }
                      setSelectedOverlayLocations((prev) =>
                        prev.map((k) =>
                          k.toLowerCase() === group.key.toLowerCase() ? clean : k
                        )
                      );
                      setEditingLocKey(null);
                    } finally {
                      setRenamingLocBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-400 bg-white px-2 py-0.5 shadow-xs"
                >
                  <input
                    type="text"
                    autoFocus
                    value={editingLocValue}
                    onChange={(e) => setEditingLocValue(e.target.value)}
                    aria-label={`Novo nome para ${group.label}`}
                    className="w-32 sm:w-40 text-[11px] font-semibold text-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!editingLocValue.trim() || renamingLocBusy}
                    title="Salvar novo nome"
                    className="rounded-full bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Cancelar edição"
                    onClick={() => setEditingLocKey(null)}
                    className="rounded-full p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={group.key}
                className={`inline-flex items-center rounded-full border text-[11px] font-semibold transition ${theme.badge} ${
                  active
                    ? overlayLocationsMode
                      ? 'ring-2 ring-violet-600/75 shadow-2xs'
                      : 'ring-2 ring-slate-900/35 shadow-2xs'
                    : group.teachers.length === 0
                      ? 'opacity-65 hover:opacity-100'
                      : 'opacity-90 hover:opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    overlayLocationsMode
                      ? toggleOverlayLocationKey(group.key)
                      : setSelectedLocation(active ? 'all' : group.key)
                  }
                  className={`inline-flex items-center gap-1.5 py-1 cursor-pointer ${
                    !group.isUnassigned && (onDeleteLocationTag || onRenameLocationTag)
                      ? 'pl-2.5 pr-1'
                      : 'px-2.5'
                  }`}
                >
                  {overlayLocationsMode && active ? (
                    <Check className="h-3 w-3 text-violet-700 shrink-0" />
                  ) : (
                    <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                  )}
                  <span>{group.label}</span>
                  <span className="rounded-full bg-white/70 px-1.5 py-0.5 text-[10px] font-bold">
                    {group.teachers.length}
                  </span>
                </button>
                {!group.isUnassigned && onRenameLocationTag && (
                  <button
                    type="button"
                    title={`Editar nome de "${group.label}"`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingLocKey(group.key);
                      setEditingLocValue(group.label);
                    }}
                    className="rounded-full p-0.5 opacity-60 hover:opacity-100 hover:bg-white/80 hover:text-indigo-800 transition cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                )}
                {!group.isUnassigned && onDeleteLocationTag && (
                  <button
                    type="button"
                    title={`Excluir local "${group.label}"`}
                    onClick={async (e) => {
                      e.stopPropagation();
                      await onDeleteLocationTag(group.label);
                      if (selectedLocation.toLowerCase() === group.key.toLowerCase()) {
                        setSelectedLocation('all');
                      }
                      setSelectedOverlayLocations((prev) =>
                        prev.filter((k) => k.toLowerCase() !== group.key.toLowerCase())
                      );
                    }}
                    className="mr-1 rounded-full p-0.5 opacity-60 hover:opacity-100 hover:bg-rose-200/70 hover:text-rose-900 transition cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}

          {onCreateLocationTag && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clean = newLocName.trim().replace(/\s+/g, ' ');
                if (!clean) return;
                await onCreateLocationTag(clean);
                setNewLocName('');
                if (overlayLocationsMode) {
                  setSelectedOverlayLocations((prev) =>
                    prev.some((k) => k.toLowerCase() === clean.toLowerCase())
                      ? prev
                      : [...prev, clean]
                  );
                } else {
                  setSelectedLocation(clean);
                }
              }}
              className="inline-flex items-center gap-1 ml-auto"
            >
              <input
                type="text"
                value={newLocName}
                onChange={(e) => setNewLocName(e.target.value)}
                placeholder="+ Novo local..."
                className="w-32 sm:w-40 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              <button
                type="submit"
                disabled={!newLocName.trim()}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Adicionar
              </button>
            </form>
          )}
        </div>

        {/* Opção contextual exibida ao sobrepor múltiplos locais */}
        {overlayLocationsMode && (
          <div className="rounded-xl border border-violet-200 bg-violet-50/75 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-violet-950">
              <Layers className="h-3.5 w-3.5 text-violet-600 shrink-0" />
              <span>
                Sobrepondo{' '}
                <strong>{selectedOverlayGroups.length}</strong>{' '}
                {selectedOverlayGroups.length === 1 ? 'local' : 'locais'}:
              </span>
              {selectedOverlayGroups.map((sg) => {
                const sgTheme = sg.isUnassigned
                  ? {
                      badge: 'bg-amber-50 text-amber-900 border-amber-300',
                      dot: 'bg-amber-500',
                    }
                  : getLocationColorTheme(sg.label, allAvailableLocationTags);
                return (
                  <button
                    key={sg.key}
                    type="button"
                    onClick={() => toggleOverlayLocationKey(sg.key)}
                    title={`Remover ${sg.label} da sobreposição`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold hover:opacity-80 cursor-pointer ${sgTheme.badge}`}
                  >
                    <span className={`h-2 w-2 rounded-full shrink-0 ${sgTheme.dot}`} />
                    <span>{sg.label}</span>
                    <X className="h-2.5 w-2.5 opacity-65" />
                  </button>
                );
              })}
              {selectedOverlayGroups.length < 2 && (
                <span className="text-[11px] font-normal text-violet-700">
                  Clique nas pílulas acima para marcar 2 ou mais locais juntos.
                </span>
              )}
            </div>
            {selectedOverlayGroups.length > 0 && (
              <div className="inline-flex rounded-xl border border-violet-200 bg-white p-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setLocationMerged('__overlay__', false)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    !isLocationMerged('__overlay__')
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Separado por segmento
                </button>
                <button
                  type="button"
                  onClick={() => setLocationMerged('__overlay__', true)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    isLocationMerged('__overlay__')
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Unir todos os segmentos
                </button>
              </div>
            )}
          </div>
        )}

        {/* Opção contextual exibida ao clicar em um local específico */}
        {!overlayLocationsMode &&
          selectedLocation !== 'all' &&
          (() => {
            const clickedGroup = locationGroups.find(
              (g) => g.key.toLowerCase() === selectedLocation.toLowerCase()
            );
            if (!clickedGroup) return null;
            const mergedNow = isLocationMerged(clickedGroup.key);
            return (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo-950 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                  <span>
                    Exibição de <strong>{clickedGroup.label}</strong>:
                  </span>
                </span>
                <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setLocationMerged(clickedGroup.key, false)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      !mergedNow
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    Separado por segmento
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationMerged(clickedGroup.key, true)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                      mergedNow
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Unir todos os segmentos do local
                  </button>
                </div>
              </div>
            );
          })()}
      </div>

      {/* Cards de grade por local */}
      {displayedGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          {overlayLocationsMode
            ? 'Selecione um ou mais locais nas pílulas acima para visualizar suas grades sobrepostas neste quadro.'
            : 'Nenhum local encontrado com professores atribuídos.'}
        </div>
      ) : (
        displayedGroups.map((group) => {
          const targetKeys =
            group.overlayKeys && group.overlayKeys.length > 0
              ? group.overlayKeys
              : [group.key];
          const isMultiOverlay = Boolean(
            group.overlayKeys && group.overlayKeys.length > 0
          );
          const isMultiLocations = targetKeys.length > 1;
          const theme =
            isMultiOverlay && isMultiLocations
              ? {
                  badge: 'bg-violet-50/95 text-violet-950 border-violet-300',
                  dot: 'bg-violet-600',
                }
              : group.isUnassigned
                ? {
                    badge: 'bg-amber-50/95 text-amber-950 border-amber-300',
                    dot: 'bg-amber-500',
                  }
                : getLocationColorTheme(
                    isMultiOverlay && group.overlaySubGroups?.[0]
                      ? group.overlaySubGroups[0].label
                      : group.label,
                    allAvailableLocationTags
                  );

          const isMergedForThisLocation = isLocationMerged(group.key);
          const locRoomConflictsCount = group.isUnassigned
            ? 0
            : allRoomConflicts.filter((rc) =>
                targetKeys.some(
                  (k) =>
                    k !== '__none__' &&
                    rc.location.toLowerCase() === k.toLowerCase()
                )
              ).length;
          const locTeacherOverlapsCount = group.teachers.reduce(
            (sum, t) => sum + (teacherOverlapsMap.get(t.id)?.length ?? 0),
            0
          );

          // Quando um local vazio é selecionado ou "Ocultar faixas vazias" é desmarcado, exibe todos os horários para alocação direta
          const showAllSlotsForRoom =
            !onlyOccupiedRows ||
            (!isMultiOverlay &&
              selectedLocation !== 'all' &&
              group.teachers.length === 0);

          // Segmentos com aulas neste(s) local(is) (ou todos os selecionados quando showAllSlotsForRoom for verdadeiro)
          const segmentBlocks = segmentsToInspect
            .map((seg) => {
              const slots = showAllSlotsForRoom
                ? seg.slots
                : seg.slots.filter((slot) =>
                    DAYS.some((d) =>
                      group.teachers.some(
                        (t) =>
                          (t.availability[seg.key]?.[d.key] ?? []).includes(slot.id) &&
                          targetKeys.some((lk) =>
                            teacherSlotMatchesLocation(t, lk, seg.key, d.key, slot.id)
                          ) &&
                          slotMatchesAgrupadaGrupoFilter(
                            t,
                            seg.key,
                            d.key,
                            slot.id,
                            activeAgrupadas,
                            activeGrupos
                          ) &&
                          (showWithoutGroup ||
                            getSlotGroup(t, seg.key, d.key, slot.id).trim().length > 0) &&
                          (showWithoutRoom ||
                            getEffectiveSlotLocations(t, seg.key, d.key, slot.id).length > 0)
                      )
                    )
                  );
              return { seg, slots };
            })
            .filter((b) => b.slots.length > 0);

          return (
            <div
              key={group.key}
              data-image-capture
              className="rounded-2xl border border-slate-200 bg-white shadow-sm print-card print-scope-target print-avoid-break"
            >
              {/* Cabeçalho colorido do local (sticky acima da grade) */}
              <div
                className={`sticky top-16 z-20 rounded-t-2xl px-5 py-3.5 border-b ${theme.badge} flex flex-col sm:flex-row sm:items-center justify-between gap-2 print-sticky-reset`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`h-3 w-3 rounded-full shrink-0 ${theme.dot}`} />
                    {isMultiOverlay ? (
                      <>
                        <h3 className="text-sm sm:text-base font-bold flex items-center gap-1.5">
                          <span>
                            {isMultiLocations
                              ? 'Locais sobrepostos:'
                              : 'Local selecionado:'}
                          </span>
                        </h3>
                        {group.overlaySubGroups?.map((sg) => {
                          const sgTheme = sg.isUnassigned
                            ? {
                                badge: 'bg-amber-100 text-amber-950 border-amber-300',
                                dot: 'bg-amber-500',
                              }
                            : getLocationColorTheme(sg.label, allAvailableLocationTags);
                          return (
                            <span
                              key={sg.key}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold shadow-2xs ${sgTheme.badge}`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${sgTheme.dot}`}
                              />
                              {sg.label}
                            </span>
                          );
                        })}
                      </>
                    ) : !group.isUnassigned &&
                      onRenameLocationTag &&
                      editingLocKey === `card:${group.key}` ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const clean = editingLocValue.trim().replace(/\s+/g, ' ');
                          if (!clean || renamingLocBusy) return;
                          setRenamingLocBusy(true);
                          try {
                            await onRenameLocationTag(group.label, clean);
                            if (selectedLocation.toLowerCase() === group.key.toLowerCase()) {
                              setSelectedLocation(clean);
                            }
                            setEditingLocKey(null);
                          } finally {
                            setRenamingLocBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-400 bg-white px-2.5 py-1 shadow-xs no-print"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingLocValue}
                          onChange={(e) => setEditingLocValue(e.target.value)}
                          aria-label={`Novo nome para ${group.label}`}
                          className="w-40 sm:w-52 text-xs font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!editingLocValue.trim() || renamingLocBusy}
                          title="Salvar novo nome do local"
                          className="rounded-lg bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLocKey(null)}
                          title="Cancelar"
                          className="rounded-lg p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <h3 className="text-sm sm:text-base font-bold">{group.label}</h3>
                        {!group.isUnassigned && onRenameLocationTag && (
                          <button
                            type="button"
                            title={`Editar nome de "${group.label}"`}
                            onClick={() => {
                              setEditingLocKey(`card:${group.key}`);
                              setEditingLocValue(group.label);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white/75 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-white hover:text-indigo-700 transition cursor-pointer no-print"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Editar nome</span>
                          </button>
                        )}
                        {!group.isUnassigned && onDeleteLocationTag && (
                          <button
                            type="button"
                            title={`Apagar tag do local "${group.label}"`}
                            onClick={async () => {
                              await onDeleteLocationTag(group.label);
                              if (
                                selectedLocation.toLowerCase() ===
                                group.key.toLowerCase()
                              ) {
                                setSelectedLocation('all');
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800 transition cursor-pointer no-print"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Apagar</span>
                          </button>
                        )}
                      </>
                    )}
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-bold">
                      {group.teachers.length}{' '}
                      {group.teachers.length === 1 ? 'professor' : 'professores'}
                    </span>
                    <span className="rounded-full bg-white/60 px-2 py-0.5 text-[11px] font-semibold">
                      {group.totalSlots} {group.totalSlots === 1 ? 'aula' : 'aulas'}
                    </span>
                    {group.isUnassigned && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                        <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                        Não ocupa nenhum local — precisa definir uma sala
                      </span>
                    )}
                    {locRoomConflictsCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-900">
                        <AlertTriangle className="h-3 w-3 text-rose-600" />
                        {locRoomConflictsCount}{' '}
                        {locRoomConflictsCount === 1
                          ? 'conflito de sala'
                          : 'conflitos de sala'}
                      </span>
                    )}
                    {locTeacherOverlapsCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        {locTeacherOverlapsCount}{' '}
                        {locTeacherOverlapsCount === 1
                          ? 'sobreposição de professor'
                          : 'sobreposições de professor'}
                      </span>
                    )}
                  </div>

                  {/* Todos os professores vinculados a este local */}
                  {group.teachers.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold opacity-80">
                        <Users className="h-3 w-3" />
                        Professores:
                      </span>
                      {group.teachers.map((t) => {
                        const tGrps = t.groups ?? [];
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSelectTeacherView(t.id)}
                            onMouseEnter={(e) => onHoverTeacher(t, e)}
                            onMouseLeave={onLeaveTeacher}
                            title={`Clique para ver apenas os horários de ${t.name}`}
                            className="inline-flex items-center gap-1 rounded-md bg-white/85 px-2 py-0.5 text-[11px] font-bold text-slate-800 hover:bg-white shadow-2xs transition cursor-pointer"
                          >
                            <span>{t.name}</span>
                            {tGrps.length > 0 && (
                              <GroupTagBadge value={tGrps.join(', ')} size="xs" />
                            )}
                            <span className="font-normal text-slate-500">
                              ({t.subjects})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs opacity-85">
                      Ainda sem aulas fixas — clique em qualquer horário livre abaixo para colocar um professor em <strong>{group.label}</strong>.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  {group.teachers.length > 0 && (
                    <div className="inline-flex rounded-xl border border-black/10 bg-white/85 p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setLocationMerged(group.key, false)}
                        title="Exibir Infantil, Fund. I e Fund. II em tabelas separadas"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          !isMergedForThisLocation
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <CalendarDays className="h-3 w-3" />
                        Por segmento
                      </button>
                      <button
                        type="button"
                        onClick={() => setLocationMerged(group.key, true)}
                        title="Unir todos os segmentos deste local na mesma linha do tempo"
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          isMergedForThisLocation
                            ? 'bg-indigo-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Layers className="h-3 w-3" />
                        Unir segmentos
                      </button>
                    </div>
                  )}
                  <GridImageActions
                    title={`Local: ${group.label}`}
                    fileBaseName={`grade-local-${group.label}`}
                    compact
                    printLabel="Imprimir Grade"
                  />
                  {historyControls}
                </div>
              </div>

              {isMergedForThisLocation && group.teachers.length > 0 ? (
                <div className="rounded-b-2xl overflow-hidden print-scroll-reset">
                  <OverlaidLocationTimeline
                    locationKey={group.key}
                    locationKeys={group.overlayKeys}
                    allAvailableLocationTags={allAvailableLocationTags}
                    groupTeachers={group.teachers}
                    allTeachers={teachers}
                    isUnassigned={group.isUnassigned}
                    showEmptyBands={!onlyOccupiedRows}
                    cellLabelMode={cellLabelMode}
                    cellColorMode={cellColorMode}
                    restrictDragToOriginal={restrictDragToOriginal}
                    showWithoutGroup={showWithoutGroup}
                    showWithoutRoom={showWithoutRoom}
                    selectedAgrupadas={activeAgrupadas}
                    selectedGrupos={activeGrupos}
                    onMoveTeacherSlot={onMoveTeacherSlot}
                    onOpenCellModal={onOpenCellModal}
                    onHoverTeacher={onHoverTeacher}
                    onLeaveTeacher={onLeaveTeacher}
                  />
                </div>
              ) : segmentBlocks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 rounded-b-2xl space-y-2.5">
                  <p>
                    Nenhuma aula marcada em <strong>{group.label}</strong> nos horários filtrados.
                  </p>
                  <button
                    type="button"
                    onClick={() => setOnlyOccupiedRows(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Mostrar todos os horários para colocar aulas em {group.label}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 rounded-b-2xl overflow-hidden print-scroll-reset">
                  {locTableDrag && locTableDrag.locationKey === group.key && (
                    <div className="px-5 py-2 bg-emerald-600 text-white text-xs font-medium flex items-center gap-2 no-print">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Movendo <strong>{locTableDrag.teacher.name}</strong> (
                        {SEGMENTS[locTableDrag.segment].shortName}{' '}
                        {locTableDrag.slotLabel}) — solte no horário desejado
                        {restrictDragToOriginal
                          ? ' (apenas ofertas do professor)'
                          : ' (qualquer horário permitido)'}
                        .
                      </span>
                    </div>
                  )}
                  {segmentBlocks.map(({ seg, slots }) => {
                    const periodGroups = groupSlotsByPeriod(slots);
                    return (
                      <div
                        key={seg.key}
                        data-image-capture
                        className="print-avoid-break bg-white"
                      >
                        <div
                          className={`px-5 py-2 ${seg.accentSoft} border-b ${seg.accentBorder} flex flex-wrap items-center justify-between gap-2`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`capture-show print-only inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${theme.badge}`}
                            >
                              {group.label}
                            </span>
                            <span className={`text-xs font-bold ${seg.accentText}`}>
                              {seg.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 no-print">
                            <span className="text-[11px] text-slate-500 hidden sm:inline">
                              Arraste para mudar de lugar ou clique na célula para editar
                            </span>
                            <GridImageActions
                              title={`${group.label} — ${seg.name}`}
                              fileBaseName={`grade-local-${group.label}-${seg.shortName}`}
                              compact
                              printLabel="Imprimir"
                            />
                          </div>
                        </div>

                        <div className="overflow-x-auto print-scroll-reset">
                          {periodGroups.map((periodGroup, pIdx) => (
                            <div
                              key={periodGroup.key}
                              data-shift-block
                              data-shift-label={
                                periodGroup.label
                                  ? `${seg.shortName}-${periodGroup.key}`
                                  : seg.shortName
                              }
                              className="print-shift-break"
                            >
                              <table className="w-full table-fixed border-collapse min-w-[720px] print-table">
                                <thead
                                  className={
                                    pIdx === 0
                                      ? 'bg-slate-50 border-b border-slate-200'
                                      : 'bg-slate-50 border-b border-slate-200 hidden print-shift-thead'
                                  }
                                >
                                  <tr>
                                    <th className="py-2.5 px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[92px] sm:w-[98px]">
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
                                  {periodGroup.label && (
                                    <tr className="bg-slate-100/80 border-y border-slate-200/80">
                                      <td colSpan={DAYS.length + 1} className="py-1.5 px-2.5">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                          {periodGroup.key === 'manha' ? (
                                            <>
                                              <Sun className="h-3.5 w-3.5 text-amber-500" />
                                              Turno da Manhã
                                            </>
                                          ) : (
                                            <>
                                              <Sunset className="h-3.5 w-3.5 text-orange-500" />
                                              Turno da Tarde
                                              {seg.key === 'fund2' &&
                                                ' (Dia de Dobra – só quarta)'}
                                            </>
                                          )}
                                        </span>
                                      </td>
                                    </tr>
                                  )}
                                  {periodGroup.slots.map((slot) => (
                                    <tr
                                      key={slot.id}
                                      className={
                                        slot.note
                                          ? 'bg-indigo-50/20'
                                          : 'hover:bg-slate-50/40'
                                      }
                                    >
                                      <td className="py-2 px-2 align-top">
                                        <div className="text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                                          {slot.label}
                                        </div>
                                        {slot.note && (
                                          <span className="inline-block mt-0.5 rounded bg-indigo-100 px-1 py-0.5 text-[9px] leading-tight font-semibold text-indigo-700">
                                            {slot.note}
                                          </span>
                                        )}
                                      </td>
                                    {DAYS.map((day) => {
                                      const allowed = isSlotAllowedOnDay(slot, day.key);
                                      if (!allowed) {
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

                                      const teachersInSlot = group.teachers.filter(
                                        (t) =>
                                          (t.availability[seg.key]?.[day.key] ?? []).includes(
                                            slot.id
                                          ) &&
                                          targetKeys.some((lk) =>
                                            teacherSlotMatchesLocation(
                                              t,
                                              lk,
                                              seg.key,
                                              day.key,
                                              slot.id
                                            )
                                          ) &&
                                          slotMatchesAgrupadaGrupoFilter(
                                            t,
                                            seg.key,
                                            day.key,
                                            slot.id,
                                            activeAgrupadas,
                                            activeGrupos
                                          ) &&
                                          (showWithoutGroup ||
                                            getSlotGroup(t, seg.key, day.key, slot.id).trim()
                                              .length > 0) &&
                                          (showWithoutRoom ||
                                            getEffectiveSlotLocations(t, seg.key, day.key, slot.id)
                                              .length > 0)
                                      );

                                      const concreteLocsByTeacher = new Map<string, string[]>();
                                      for (const t of teachersInSlot) {
                                        const cLocs = getEffectiveSlotLocations(
                                          t,
                                          seg.key,
                                          day.key,
                                          slot.id
                                        ).filter((loc) =>
                                          targetKeys.some(
                                            (k) =>
                                              k !== '__none__' &&
                                              k.toLowerCase() === loc.toLowerCase()
                                          )
                                        );
                                        concreteLocsByTeacher.set(t.id, cLocs);
                                      }

                                      const hasSameConcreteRoom = (aId: string, bId: string) => {
                                        const aLocs = concreteLocsByTeacher.get(aId) ?? [];
                                        const bLocs = concreteLocsByTeacher.get(bId) ?? [];
                                        return aLocs.some((la) =>
                                          bLocs.some((lb) => lb.toLowerCase() === la.toLowerCase())
                                        );
                                      };

                                      const sameSlotRoomConflictIds = new Set<string>();
                                      if (!group.isUnassigned) {
                                        for (let i = 0; i < teachersInSlot.length; i++) {
                                          for (let j = i + 1; j < teachersInSlot.length; j++) {
                                            if (
                                              hasSameConcreteRoom(
                                                teachersInSlot[i].id,
                                                teachersInSlot[j].id
                                              )
                                            ) {
                                              sameSlotRoomConflictIds.add(teachersInSlot[i].id);
                                              sameSlotRoomConflictIds.add(teachersInSlot[j].id);
                                            }
                                          }
                                        }
                                      }

                                      const crossDiffTeacherConflicts = (() => {
                                        if (group.isUnassigned || teachersInSlot.length === 0) {
                                          return [];
                                        }
                                        const seen = new Set<string>();
                                        const list: Array<{
                                          teacher: TeacherRecord;
                                          segmentName: string;
                                          slotLabel: string;
                                          conflictWithIds: Set<string>;
                                        }> = [];
                                        for (const ts of teachersInSlot) {
                                          const cLocs = concreteLocsByTeacher.get(ts.id) ?? [];
                                          for (const cLoc of cLocs) {
                                            const overlaps = getOverlappingRoomTeachers(
                                              group.teachers,
                                              cLoc,
                                              seg.key,
                                              day.key,
                                              slot.startMinutes,
                                              slot.endMinutes,
                                              slot.id
                                            );
                                            for (const ov of overlaps) {
                                              if (ov.teacher.id === ts.id) continue;
                                              const sig = `${ov.teacher.id}|${ov.segmentName}|${ov.slotLabel}`;
                                              if (!seen.has(sig)) {
                                                seen.add(sig);
                                                list.push({
                                                  ...ov,
                                                  conflictWithIds: new Set([ts.id]),
                                                });
                                              } else {
                                                const existing = list.find(
                                                  (x) =>
                                                    `${x.teacher.id}|${x.segmentName}|${x.slotLabel}` ===
                                                    sig
                                                );
                                                existing?.conflictWithIds.add(ts.id);
                                              }
                                            }
                                          }
                                        }
                                        return list;
                                      })();

                                      const crossAnyInRoom =
                                        !group.isUnassigned &&
                                        !isMultiLocations &&
                                        teachersInSlot.length === 0
                                          ? getOverlappingRoomTeachers(
                                              group.teachers,
                                              group.key,
                                              seg.key,
                                              day.key,
                                              slot.startMinutes,
                                              slot.endMinutes,
                                              slot.id
                                            )
                                          : [];

                                      const hasRoomConflict =
                                        !group.isUnassigned &&
                                        (sameSlotRoomConflictIds.size > 0 ||
                                          crossDiffTeacherConflicts.length > 0);

                                      const hasTeacherOverlapInCell =
                                        teachersInSlot.some(
                                          (t) =>
                                            getCellOverlaps(
                                              teacherOverlapsMap.get(t.id) ?? [],
                                              seg.key,
                                              day.key,
                                              slot.id
                                            ).length > 0
                                        );

                                      const cellDropKey = `${group.key}|${seg.key}|${day.key}|${slot.id}`;
                                      const isDraggingInThisLoc =
                                        Boolean(locTableDrag) &&
                                        locTableDrag?.locationKey === group.key;
                                      const isDragSource =
                                        isDraggingInThisLoc &&
                                        locTableDrag?.segment === seg.key &&
                                        locTableDrag?.day === day.key &&
                                        locTableDrag?.slotId === slot.id;
                                      const isDraggedOfferedHere =
                                        isDraggingInThisLoc &&
                                        locTableDrag
                                          ? (
                                              getOriginalAvailability(
                                                locTableDrag.teacher
                                              )[seg.key]?.[day.key] ?? []
                                            ).includes(slot.id)
                                          : false;
                                      const dragMoveConflict =
                                        isDraggingInThisLoc &&
                                        locTableDrag &&
                                        !isDragSource
                                          ? findTeacherMoveConflict(
                                              locTableDrag.teacher.availability,
                                              locTableDrag.segment,
                                              locTableDrag.day,
                                              locTableDrag.slotId,
                                              seg.key,
                                              day.key,
                                              slot.id
                                            )
                                          : null;
                                      const agConflict =
                                        isDraggingInThisLoc &&
                                        locTableDrag &&
                                        !isDragSource
                                          ? findAgrupadaGrupoTimeConflict(
                                              teachers,
                                              locTableDrag.teacher,
                                              seg.key,
                                              day.key,
                                              slot.id,
                                              {
                                                fromSegment: locTableDrag.segment,
                                                fromDay: locTableDrag.day,
                                                fromSlotId: locTableDrag.slotId,
                                              }
                                            )
                                          : null;
                                      const isValidDrop =
                                        isDraggingInThisLoc &&
                                        !isDragSource &&
                                        !dragMoveConflict &&
                                        !agConflict &&
                                        (!restrictDragToOriginal ||
                                          isDraggedOfferedHere);
                                      const isDragOver =
                                        locTableDragOverKey === cellDropKey;

                                      return (
                                        <td key={day.key} className="py-1.5 px-1.5 align-top">
                                          <div
                                            role="button"
                                            tabIndex={0}
                                            title={
                                              dragMoveConflict && locTableDrag
                                                ? `Bloqueado: ${locTableDrag.teacher.name} já possui aula em ${SEGMENTS[dragMoveConflict.segment].shortName} (${dragMoveConflict.slot.label})`
                                                : agConflict
                                                  ? `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${day.label} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName})`
                                                  : undefined
                                            }
                                            onClick={() =>
                                              onOpenCellModal(
                                                seg.key,
                                                day.key,
                                                slot.id,
                                                group.isUnassigned || isMultiLocations
                                                  ? undefined
                                                  : group.label,
                                                undefined,
                                                {
                                                  locationKeyFilter: isMultiLocations
                                                    ? undefined
                                                    : group.key,
                                                  locationKeysFilter: isMultiLocations
                                                    ? targetKeys
                                                    : undefined,
                                                  useFilters: true,
                                                }
                                              )
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                onOpenCellModal(
                                                  seg.key,
                                                  day.key,
                                                  slot.id,
                                                  group.isUnassigned || isMultiLocations
                                                    ? undefined
                                                    : group.label,
                                                  undefined,
                                                  {
                                                    locationKeyFilter: isMultiLocations
                                                      ? undefined
                                                      : group.key,
                                                    locationKeysFilter: isMultiLocations
                                                      ? targetKeys
                                                      : undefined,
                                                    useFilters: true,
                                                  }
                                                );
                                              }
                                            }}
                                            onDragOver={(e) => {
                                              if (isValidDrop) {
                                                e.preventDefault();
                                                e.dataTransfer.dropEffect = 'move';
                                                if (locTableDragOverKey !== cellDropKey) {
                                                  setLocTableDragOverKey(cellDropKey);
                                                }
                                              } else if (locTableDragOverKey === cellDropKey) {
                                                setLocTableDragOverKey(null);
                                              }
                                            }}
                                            onDragLeave={() => {
                                              if (locTableDragOverKey === cellDropKey) {
                                                setLocTableDragOverKey(null);
                                              }
                                            }}
                                            onDrop={async (e) => {
                                              if (!isValidDrop || !locTableDrag) return;
                                              e.preventDefault();
                                              const dragSnapshot = locTableDrag;
                                              setLocTableDrag(null);
                                              setLocTableDragOverKey(null);
                                              await onMoveTeacherSlot(
                                                dragSnapshot.teacher,
                                                dragSnapshot.segment,
                                                dragSnapshot.day,
                                                dragSnapshot.slotId,
                                                seg.key,
                                                day.key,
                                                slot.id
                                              );
                                            }}
                                            className={`w-full min-h-[48px] rounded-xl border p-1.5 text-left transition ${
                                              dragMoveConflict || agConflict
                                                ? 'border-rose-300 bg-rose-50/45 opacity-70 cursor-not-allowed'
                                                : isDragOver && isValidDrop
                                                  ? 'border-emerald-500 bg-emerald-100 ring-2 ring-emerald-400 shadow-sm cursor-pointer'
                                                  : isValidDrop && isDraggedOfferedHere
                                                    ? 'border-emerald-400 bg-emerald-50/75 ring-2 ring-emerald-300/80 cursor-pointer'
                                                    : isValidDrop
                                                      ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-200 cursor-pointer'
                                                      : hasRoomConflict
                                                        ? 'border-rose-400 bg-rose-50/85 ring-1 ring-rose-300 cursor-pointer'
                                                      : hasTeacherOverlapInCell
                                                        ? 'border-amber-400 bg-amber-50/80 ring-1 ring-amber-300'
                                                        : teachersInSlot.length > 0
                                                          ? 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-xs'
                                                          : !group.isUnassigned && crossAnyInRoom.length > 0
                                                            ? 'border-amber-300 bg-amber-50/70 hover:border-amber-400'
                                                            : !group.isUnassigned
                                                              ? 'border-emerald-200 bg-emerald-50/55 hover:bg-emerald-50 hover:border-emerald-300'
                                                              : 'border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                                            }`}
                                          >
                                            {teachersInSlot.length === 0 ? (
                                              isValidDrop ? (
                                                <span className="text-[11px] font-medium text-emerald-700">
                                                  {isDraggedOfferedHere
                                                    ? 'Soltar aqui (Oferta)'
                                                    : 'Soltar aqui'}
                                                </span>
                                              ) : !group.isUnassigned && crossAnyInRoom.length > 0 ? (
                                                <div
                                                  className="space-y-0.5 text-[10px] text-amber-900"
                                                  title={`Local ocupado em outro segmento: ${crossAnyInRoom.map((c) => `${c.teacher.name} (${c.segmentName} ${c.slotLabel})`).join(', ')}`}
                                                >
                                                  <div className="inline-flex items-center gap-1 font-bold text-amber-800">
                                                    <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                                    Ocupado (outro seg.)
                                                  </div>
                                                  <div className="truncate text-[9px] text-amber-800/90">
                                                    {crossAnyInRoom[0].teacher.name.split(' ')[0]} ·{' '}
                                                    {crossAnyInRoom[0].segmentName} (
                                                    {crossAnyInRoom[0].slotLabel})
                                                  </div>
                                                </div>
                                              ) : !group.isUnassigned ? (
                                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100/80 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 print-chip">
                                                  <Check className="h-3 w-3 shrink-0" />
                                                  Espaço livre
                                                </span>
                                              ) : (
                                                <span className="text-[11px] text-slate-300">—</span>
                                              )
                                            ) : (
                                              <div className="space-y-1">
                                                <div className="flex flex-wrap items-center justify-between gap-1">
                                                  <span
                                                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${seg.badgeClasses}`}
                                                  >
                                                    {teachersInSlot.length}{' '}
                                                    {teachersInSlot.length === 1
                                                      ? 'aula'
                                                      : 'aulas'}
                                                  </span>
                                                  <div className="flex flex-wrap items-center gap-1">
                                                    {isValidDrop &&
                                                      isDraggedOfferedHere && (
                                                        <span className="text-[9px] font-bold text-emerald-700">
                                                          Oferta
                                                        </span>
                                                      )}
                                                    {hasRoomConflict && (
                                                      <span
                                                        className="inline-flex items-center gap-0.5 rounded-full bg-rose-200 px-1.5 py-0.5 text-[9px] font-bold text-rose-950"
                                                        title={
                                                          crossDiffTeacherConflicts.length > 0
                                                            ? `Mesma sala ocupada simultaneamente por outro professor: ${crossDiffTeacherConflicts.map((c) => `${c.teacher.name} (${c.segmentName} ${c.slotLabel})`).join(', ')}`
                                                            : 'Mais de 1 professor usando esta mesma sala neste horário'
                                                        }
                                                      >
                                                        <AlertTriangle className="h-2.5 w-2.5" />
                                                        Conflito sala
                                                      </span>
                                                    )}
                                                    {hasTeacherOverlapInCell && (
                                                      <span
                                                        className="inline-flex items-center gap-0.5 rounded-full bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold text-amber-950"
                                                        title="Professor alocado em mais de uma aula no mesmo horário"
                                                      >
                                                        <AlertTriangle className="h-2.5 w-2.5" />
                                                        Horário duplo
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="flex flex-wrap gap-1">
                                                  {teachersInSlot.map((t) => {
                                                    const slotGroup = getSlotGroup(
                                                      t,
                                                      seg.key,
                                                      day.key,
                                                      slot.id
                                                    );
                                                    const tConcreteLocs =
                                                      concreteLocsByTeacher.get(t.id) ?? [];
                                                    const tIsUnassigned =
                                                      tConcreteLocs.length === 0 &&
                                                      targetKeys.includes('__none__');
                                                    const tSelfOverlap =
                                                      getCellOverlaps(
                                                        teacherOverlapsMap.get(t.id) ?? [],
                                                        seg.key,
                                                        day.key,
                                                        slot.id
                                                      ).length > 0;
                                                    const tRoomConflict =
                                                      !group.isUnassigned &&
                                                      (sameSlotRoomConflictIds.has(t.id) ||
                                                        crossDiffTeacherConflicts.some((c) =>
                                                          c.conflictWithIds.has(t.id)
                                                        ));
                                                    const displayLabel = getCellDisplayLabel(
                                                       t,
                                                       cellLabelMode
                                                     );
                                                     const subjTheme =
                                                       cellColorMode === 'subject'
                                                         ? getSubjectColorTheme(t.subjects)
                                                         : null;
                                                     const locChipTheme = tIsUnassigned
                                                       ? {
                                                           badge:
                                                             'bg-amber-50 text-amber-950 border-amber-300',
                                                           dot: 'bg-amber-500',
                                                         }
                                                       : tConcreteLocs.length > 0
                                                         ? getLocationColorTheme(
                                                             tConcreteLocs[0],
                                                             allAvailableLocationTags
                                                           )
                                                         : theme;
                                                     const chipTheme =
                                                       subjTheme ??
                                                       (isMultiLocations ? locChipTheme : theme);
                                                     return (
                                                       <span
                                                         key={t.id}
                                                         draggable
                                                         onDragStart={(e) => {
                                                           e.stopPropagation();
                                                           onLeaveTeacher();
                                                           e.dataTransfer.effectAllowed =
                                                             'move';
                                                           e.dataTransfer.setData(
                                                             'text/plain',
                                                             `${t.id}|${seg.key}|${day.key}|${slot.id}`
                                                           );
                                                           setLocTableDrag({
                                                             locationKey: group.key,
                                                             teacher: t,
                                                             segment: seg.key,
                                                             day: day.key,
                                                             slotId: slot.id,
                                                             slotLabel: slot.label,
                                                           });
                                                         }}
                                                         onDragEnd={() => {
                                                           setLocTableDrag(null);
                                                           setLocTableDragOverKey(null);
                                                         }}
                                                         onMouseEnter={(e) =>
                                                           onHoverTeacher(t, e, slotGroup, {
                                                             segment: seg.key,
                                                             day: day.key,
                                                             slotId: slot.id,
                                                           })
                                                         }
                                                         onMouseLeave={onLeaveTeacher}
                                                         onClick={(e) => {
                                                           e.stopPropagation();
                                                           onLeaveTeacher();
                                                            onOpenCellModal(
                                                              seg.key,
                                                              day.key,
                                                              slot.id,
                                                              tConcreteLocs[0] ??
                                                                (group.isUnassigned || isMultiLocations
                                                                  ? undefined
                                                                  : group.label),
                                                              undefined,
                                                              {
                                                                focusTeacherId: t.id,
                                                                locationKeyFilter: isMultiLocations
                                                                  ? undefined
                                                                  : group.key,
                                                                locationKeysFilter: isMultiLocations
                                                                  ? targetKeys
                                                                  : undefined,
                                                                useFilters: true,
                                                              }
                                                            );
                                                         }}
                                                         className={`inline-flex items-center gap-1 max-w-full truncate rounded-md border px-1.5 py-0.5 text-[11px] font-semibold cursor-grab active:cursor-grabbing transition hover:brightness-95 print-chip ${chipTheme.badge} ${
                                                           group.isUnassigned || tIsUnassigned
                                                             ? 'border-dashed'
                                                             : ''
                                                         } ${
                                                           tRoomConflict
                                                             ? 'ring-1 ring-rose-500'
                                                             : tSelfOverlap
                                                               ? 'ring-1 ring-amber-500'
                                                               : ''
                                                         }`}
                                                         title={`${t.name}${slotGroup ? ` [${slotGroup}]` : ''} (${t.subjects})${tConcreteLocs.length > 0 ? ` • ${tConcreteLocs.join(', ')}` : ''}${group.isUnassigned || tIsUnassigned ? ' • Sem sala (disponível, precisa ter uma sala — não ocupa local)' : ''}${tRoomConflict ? ' • CONFLITO DE SALA' : ''}${tSelfOverlap ? ' • SOBREPOSIÇÃO DO PROFESSOR' : ''} • Arraste para mudar de horário ou clique para editar esta célula`}
                                                       >
                                                         <GripVertical className="h-2.5 w-2.5 opacity-45 shrink-0 no-print" />
                                                         <span
                                                           className={`h-2 w-2 rounded-full shrink-0 ${
                                                             subjTheme
                                                               ? isMultiLocations
                                                                 ? locChipTheme.dot
                                                                 : theme.dot
                                                               : chipTheme.dot
                                                           }`}
                                                         />
                                                        <span className="truncate print-chip">
                                                          {displayLabel}
                                                        </span>
                                                        {slotGroup && (
                                                          <GroupTagBadge value={slotGroup} size="xs" />
                                                        )}
                                                        {isMultiLocations &&
                                                          tConcreteLocs.map((loc) => {
                                                            const lTheme = getLocationColorTheme(
                                                              loc,
                                                              allAvailableLocationTags
                                                            );
                                                            return (
                                                              <span
                                                                key={loc}
                                                                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[8.5px] font-bold border bg-white/85 shrink-0 ${lTheme.badge}`}
                                                              >
                                                                <span
                                                                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${lTheme.dot}`}
                                                                />
                                                                <span className="truncate max-w-[72px]">
                                                                  {loc}
                                                                </span>
                                                              </span>
                                                            );
                                                          })}
                                                        {(group.isUnassigned || tIsUnassigned) && (
                                                          <span className="rounded bg-amber-200/95 border border-amber-400/80 px-1 py-0.2 text-[8.5px] font-bold text-amber-950 leading-none shrink-0">
                                                            Sem sala
                                                          </span>
                                                        )}
                                                        {tRoomConflict && (
                                                          <AlertTriangle className="h-3 w-3 text-rose-600 shrink-0" />
                                                        )}
                                                        {tSelfOverlap && (
                                                          <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                                                        )}
                                                      </span>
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
                                </tbody>
                              </table>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
