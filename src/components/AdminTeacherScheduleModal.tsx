import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  GripVertical,
  Lock,
  MapPin,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sun,
  Sunset,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  DAYS,
  SEGMENTS,
  SEGMENT_LIST,
  type AvailabilityMap,
  NO_GROUP_SLOT_VALUE,
  NO_ROOM_SLOT_VALUE,
  type DayKey,
  type SegmentKey,
  type SlotGroupMap,
  type TeacherRecord,
  cloneAvailability,
  countSegmentSlots,
  detectOverlaps,
  extractAgrupadasAndGrupos,
  findAgrupadaGrupoTimeConflict,
  findTeacherMoveConflict,
  getCellOverlaps,
  getDayShort,
  getEffectiveSlotLocations,
  getExplicitSlotGroup,
  getOriginalAvailability,
  getOriginalSegments,
  getSlotGroup,
  groupSlotsByPeriod,
  isAvailabilityEqual,
  isNoGroupTag,
  isNoRoomLocation,
  isPhysicalEducationTeacher,
  isSegmentsEqual,
  isSlotAllowedOnDay,
  isSlotExplicitlyWithoutGroup,
  makeSlotGroupKey,
  normalizeSlotGroups,
  splitGroupTags,
} from '../data/schedules';
import {
  permanentlyDeleteTeacherSlot,
  resetTeacherToOriginal,
  saveTeacher,
  updateTeacherGroups,
  updateTeacherLocations,
} from '../services/storage';
import { GroupSiglaPicker, TeacherGroupPicker } from './GroupSiglaPicker';
import { GroupTagBadge } from './GroupTagBadge';
import { GridImageActions } from './GridImageActions';
import { LocationTagPicker } from './LocationTagPicker';

interface AdminTeacherScheduleModalProps {
  teacher: TeacherRecord;
  allTeachers?: TeacherRecord[];
  availableLocationTags: string[];
  availableGroupSiglas: string[];
  onCreateLocationTag: (tag: string) => Promise<void> | void;
  onRenameLocationTag?: (oldTag: string, newTag: string) => Promise<void> | void;
  onDeleteLocationTag?: (tag: string) => Promise<void> | void;
  onCreateGroupSigla: (sigla: string) => Promise<void> | void;
  onRenameGroupSigla?: (oldSigla: string, newSigla: string) => Promise<void> | void;
  onDeleteGroupSigla?: (sigla: string) => Promise<void> | void;
  onRecordHistory?: (
    label: string,
    before: TeacherRecord,
    after: TeacherRecord
  ) => void;
  onClose: () => void;
  onEditMetadata: (teacher: TeacherRecord) => void;
  onNotify: (message: string) => void;
}

interface MovingSource {
  segment: SegmentKey;
  day: DayKey;
  slotId: string;
  slotLabel: string;
}

interface DraftSnapshot {
  segments: SegmentKey[];
  availability: AvailabilityMap;
  slotGroups: SlotGroupMap;
  slotLocations: SlotGroupMap;
}

export function AdminTeacherScheduleModal({
  teacher,
  allTeachers = [],
  availableLocationTags,
  availableGroupSiglas,
  onCreateLocationTag,
  onRenameLocationTag,
  onDeleteLocationTag,
  onCreateGroupSigla,
  onRenameGroupSigla,
  onDeleteGroupSigla,
  onRecordHistory,
  onClose,
  onEditMetadata,
  onNotify,
}: AdminTeacherScheduleModalProps) {
  const agrupadaGrupoOptions = useMemo(
    () => extractAgrupadasAndGrupos(allTeachers, availableGroupSiglas),
    [allTeachers, availableGroupSiglas]
  );
  const originalAvailability = useMemo(
    () => getOriginalAvailability(teacher),
    [teacher]
  );
  const originalSegments = useMemo(() => getOriginalSegments(teacher), [teacher]);

  const [draftSegments, setDraftSegments] = useState<SegmentKey[]>([
    ...teacher.segments,
  ]);
  const [draftAvailability, setDraftAvailability] = useState<AvailabilityMap>(() =>
    cloneAvailability(teacher.availability)
  );
  const [draftSlotGroups, setDraftSlotGroups] = useState<SlotGroupMap>(() =>
    normalizeSlotGroups(teacher.slotGroups)
  );
  const [draftSlotLocations, setDraftSlotLocations] = useState<SlotGroupMap>(() =>
    normalizeSlotGroups(teacher.slotLocations)
  );
  const [undoStack, setUndoStack] = useState<DraftSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DraftSnapshot[]>([]);
  const [editingSiglaCell, setEditingSiglaCell] = useState<MovingSource | null>(null);
  const [editingLocationCell, setEditingLocationCell] = useState<MovingSource | null>(null);
  const [newModalLocName, setNewModalLocName] = useState('');
  const [movingSource, setMovingSource] = useState<MovingSource | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [restrictMoveToOriginal, setRestrictMoveToOriginal] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const lastSavedTeacherRef = useRef<TeacherRecord>(teacher);

  function captureSnapshot(): DraftSnapshot {
    return {
      segments: [...draftSegments],
      availability: cloneAvailability(draftAvailability),
      slotGroups: { ...draftSlotGroups },
      slotLocations: { ...draftSlotLocations },
    };
  }

  function pushUndoSnapshot() {
    setUndoStack((prev) => [...prev.slice(-39), captureSnapshot()]);
    setRedoStack([]);
  }

  function handleDraftUndo() {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [...prev.slice(-39), captureSnapshot()]);
    setUndoStack((prev) => prev.slice(0, -1));
    setDraftSegments([...previous.segments]);
    setDraftAvailability(cloneAvailability(previous.availability));
    setDraftSlotGroups({ ...previous.slotGroups });
    setDraftSlotLocations({ ...previous.slotLocations });
    setMovingSource(null);
  }

  function handleDraftRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [...prev.slice(-39), captureSnapshot()]);
    setRedoStack((prev) => prev.slice(0, -1));
    setDraftSegments([...next.segments]);
    setDraftAvailability(cloneAvailability(next.availability));
    setDraftSlotGroups({ ...next.slotGroups });
    setDraftSlotLocations({ ...next.slotLocations });
    setMovingSource(null);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleDraftRedo();
        } else {
          handleDraftUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleDraftRedo();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  const overlaps = useMemo(
    () => detectOverlaps(draftAvailability, draftSegments),
    [draftAvailability, draftSegments]
  );

  const hasUnsavedChanges = useMemo(() => {
    const savedGroups = normalizeSlotGroups(teacher.slotGroups);
    const groupsChanged =
      JSON.stringify(draftSlotGroups) !== JSON.stringify(savedGroups);
    const savedLocs = normalizeSlotGroups(teacher.slotLocations);
    const locsChanged =
      JSON.stringify(draftSlotLocations) !== JSON.stringify(savedLocs);
    return (
      !isAvailabilityEqual(draftAvailability, teacher.availability) ||
      !isSegmentsEqual(draftSegments, teacher.segments) ||
      groupsChanged ||
      locsChanged
    );
  }, [draftAvailability, draftSegments, draftSlotGroups, draftSlotLocations, teacher]);

  const differsFromOriginal = useMemo(() => {
    const origGroups = normalizeSlotGroups(teacher.originalSlotGroups);
    const origLocs = normalizeSlotGroups(teacher.originalSlotLocations);
    const curGroups = normalizeSlotGroups(draftSlotGroups);
    const curLocs = normalizeSlotGroups(draftSlotLocations);
    return (
      !isAvailabilityEqual(draftAvailability, originalAvailability) ||
      !isSegmentsEqual(draftSegments, originalSegments) ||
      JSON.stringify(curGroups) !== JSON.stringify(origGroups) ||
      JSON.stringify(curLocs) !== JSON.stringify(origLocs)
    );
  }, [
    draftAvailability,
    draftSegments,
    draftSlotGroups,
    draftSlotLocations,
    originalAvailability,
    originalSegments,
    teacher.originalSlotGroups,
    teacher.originalSlotLocations,
  ]);

  function isInOriginal(seg: SegmentKey, day: DayKey, slotId: string): boolean {
    return (originalAvailability[seg]?.[day] ?? []).includes(slotId);
  }

  function isSelected(seg: SegmentKey, day: DayKey, slotId: string): boolean {
    return (draftAvailability[seg]?.[day] ?? []).includes(slotId);
  }

  function toggleSegment(segKey: SegmentKey) {
    if (draftSegments.includes(segKey) && draftSegments.length === 1) return;
    pushUndoSnapshot();
    setDraftSegments((prev) => {
      if (prev.includes(segKey)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== segKey);
      }
      return [...prev, segKey];
    });
  }

  function toggleSlot(seg: SegmentKey, day: DayKey, slotId: string) {
    const currentlySelected = isSelected(seg, day, slotId);
    if (!currentlySelected) {
      const agConflict = findAgrupadaGrupoTimeConflict(
        allTeachers,
        { id: teacher.id, groups: teacher.groups, slotGroups: draftSlotGroups },
        seg,
        day,
        slotId
      );
      if (agConflict) {
        onNotify(
          `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(day)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
        );
        return;
      }
    }
    pushUndoSnapshot();
    setDraftAvailability((prev) => {
      const next = cloneAvailability(prev);
      const list = next[seg][day];
      if (list.includes(slotId)) {
        next[seg][day] = list.filter((id) => id !== slotId);
      } else {
        next[seg][day] = [...list, slotId];
      }
      return next;
    });
    if (currentlySelected) {
      const key = makeSlotGroupKey(seg, day, slotId);
      setDraftSlotGroups((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setDraftSlotLocations((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  function executeMove(
    source: MovingSource,
    targetDay: DayKey,
    targetSlotId: string
  ) {
    if (source.day === targetDay && source.slotId === targetSlotId) {
      setMovingSource(null);
      return;
    }

    const moveConflict = findTeacherMoveConflict(
      draftAvailability,
      source.segment,
      source.day,
      source.slotId,
      source.segment,
      targetDay,
      targetSlotId
    );
    if (moveConflict) {
      onNotify(
        `Não é possível mover para este horário: o professor já está vinculado em ${SEGMENTS[moveConflict.segment].shortName} (${moveConflict.slot.label}).`
      );
      return;
    }

    const agConflict = findAgrupadaGrupoTimeConflict(
      allTeachers,
      { id: teacher.id, groups: teacher.groups, slotGroups: draftSlotGroups },
      source.segment,
      targetDay,
      targetSlotId,
      {
        fromSegment: source.segment,
        fromDay: source.day,
        fromSlotId: source.slotId,
      }
    );
    if (agConflict) {
      onNotify(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(targetDay)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }

    const inOriginal = isInOriginal(source.segment, targetDay, targetSlotId);
    if (restrictMoveToOriginal && !inOriginal) {
      onNotify(
        'Movimentação bloqueada fora da disponibilidade oferecida pelo professor. Desmarque a trava se desejar mover livremente.'
      );
      return;
    }

    pushUndoSnapshot();
    setDraftAvailability((prev) => {
      const next = cloneAvailability(prev);
      next[source.segment][source.day] = next[source.segment][source.day].filter(
        (id) => id !== source.slotId
      );
      if (!next[source.segment][targetDay].includes(targetSlotId)) {
        next[source.segment][targetDay] = [
          ...next[source.segment][targetDay],
          targetSlotId,
        ];
      }
      return next;
    });

    const fromKey = makeSlotGroupKey(source.segment, source.day, source.slotId);
    const toKey = makeSlotGroupKey(source.segment, targetDay, targetSlotId);
    setDraftSlotGroups((prev) => {
      if (!prev[fromKey]) return prev;
      const next = { ...prev };
      if (!next[toKey]) next[toKey] = next[fromKey];
      delete next[fromKey];
      return next;
    });
    setDraftSlotLocations((prev) => {
      if (!prev[fromKey]) return prev;
      const next = { ...prev };
      if (!next[toKey]) next[toKey] = next[fromKey];
      delete next[fromKey];
      return next;
    });

    setMovingSource(null);
    setDragOverKey(null);
  }

  function handleCellClick(seg: SegmentKey, day: DayKey, slotId: string) {
    if (movingSource) {
      if (movingSource.segment !== seg) {
        onNotify('Movimente o horário dentro do mesmo segmento.');
        return;
      }
      executeMove(movingSource, day, slotId);
      return;
    }
    toggleSlot(seg, day, slotId);
  }

  async function handleAssignDraftSigla(sigla: string) {
    if (!editingSiglaCell) return;
    const clean = sigla.trim().replace(/\s+/g, ' ');
    const isClearing =
      clean === '' || clean === NO_GROUP_SLOT_VALUE || isNoGroupTag(clean);
    if (!isClearing) {
      const agConflict = findAgrupadaGrupoTimeConflict(
        allTeachers,
        { id: teacher.id, groups: teacher.groups, slotGroups: draftSlotGroups },
        editingSiglaCell.segment,
        editingSiglaCell.day,
        editingSiglaCell.slotId,
        { overrideRawGroup: clean }
      );
      if (agConflict) {
        onNotify(
          `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(editingSiglaCell.day)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
        );
        return;
      }
    }
    pushUndoSnapshot();
    const key = makeSlotGroupKey(
      editingSiglaCell.segment,
      editingSiglaCell.day,
      editingSiglaCell.slotId
    );
    const hasDefaultGroup = (teacher.groups ?? []).some(
      (g) => g.trim() && !isNoGroupTag(g)
    );
    if (clean === NO_GROUP_SLOT_VALUE || (clean && isNoGroupTag(clean))) {
      setDraftSlotGroups((prev) => {
        const next = { ...prev };
        if (hasDefaultGroup) {
          next[key] = NO_GROUP_SLOT_VALUE;
        } else {
          delete next[key];
        }
        return next;
      });
    } else if (clean) {
      const parts = splitGroupTags(clean);
      const uniqueParts = Array.from(
        new Map(parts.map((p) => [p.toLowerCase(), p])).values()
      );
      setDraftSlotGroups((prev) => ({
        ...prev,
        [key]: uniqueParts.join(', '),
      }));
      const knownLower = new Set(
        availableGroupSiglas.map((s) => s.trim().toLowerCase())
      );
      for (const part of uniqueParts) {
        if (!knownLower.has(part.toLowerCase())) {
          await onCreateGroupSigla(part);
        }
      }
    } else {
      setDraftSlotGroups((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function handleAssignDraftLocation(locationName: string) {
    if (!editingLocationCell) return;
    pushUndoSnapshot();
    const clean = locationName.trim().replace(/\s+/g, ' ');
    const key = makeSlotGroupKey(
      editingLocationCell.segment,
      editingLocationCell.day,
      editingLocationCell.slotId
    );
    if (clean === NO_ROOM_SLOT_VALUE || (clean && isNoRoomLocation(clean))) {
      const hasDefaultLoc = (teacher.locations ?? []).some(
        (l) => l.trim() && !isNoRoomLocation(l)
      );
      setDraftSlotLocations((prev) => {
        const next = { ...prev };
        if (hasDefaultLoc) {
          next[key] = NO_ROOM_SLOT_VALUE;
        } else {
          delete next[key];
        }
        return next;
      });
    } else if (clean) {
      await onCreateLocationTag(clean);
      setDraftSlotLocations((prev) => ({ ...prev, [key]: clean }));
    } else {
      setDraftSlotLocations((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function persistDraft(options?: { closeAfter?: boolean; silent?: boolean }) {
    if (!hasUnsavedChanges) {
      if (options?.closeAfter) onClose();
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const previous = lastSavedTeacherRef.current;
      const saved = await saveTeacher(
        {
          ...teacher,
          segments: draftSegments,
          availability: draftAvailability,
          slotGroups: normalizeSlotGroups(draftSlotGroups),
          slotLocations: normalizeSlotGroups(draftSlotLocations),
          originalSegments,
          originalAvailability,
          originalSlotGroups: teacher.originalSlotGroups ?? {},
          originalSlotLocations: teacher.originalSlotLocations ?? {},
        },
        { source: 'admin' }
      );
      lastSavedTeacherRef.current = saved;
      onRecordHistory?.(`Alterar grade de ${teacher.name}`, previous, saved);
      if (!options?.silent) {
        onNotify(`Alterações na grade de ${teacher.name} salvas com sucesso!`);
      }
      if (options?.closeAfter) {
        onClose();
      }
    } catch (err) {
      console.error('Erro ao salvar alterações da grade:', err);
      onNotify('Erro ao salvar alterações na nuvem. Verifique sua conexão e tente novamente.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const timer = window.setTimeout(() => {
      void persistDraft({ silent: true });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    hasUnsavedChanges,
    draftAvailability,
    draftSegments,
    draftSlotGroups,
    draftSlotLocations,
  ]);

  async function handleCloseWithFlush() {
    if (hasUnsavedChanges) {
      await persistDraft({ closeAfter: true, silent: true });
      return;
    }
    onClose();
  }

  async function handleSave() {
    await persistDraft({ closeAfter: true, silent: false });
  }

  async function handleResetToOriginal() {
    const confirmed = window.confirm(
      `Restaurar a grade de "${teacher.name}" exatamente para a versão enviada pelo professor?`
    );
    if (!confirmed) return;

    setSaving(true);
    try {
      pushUndoSnapshot();
      const restored = await resetTeacherToOriginal(teacher);
      lastSavedTeacherRef.current = restored;
      onRecordHistory?.(`Resetar grade de ${teacher.name}`, teacher, restored);
      setDraftSegments([...restored.segments]);
      setDraftAvailability(cloneAvailability(restored.availability));
      setDraftSlotGroups(normalizeSlotGroups(restored.slotGroups));
      setDraftSlotLocations(normalizeSlotGroups(restored.slotLocations));
      setMovingSource(null);
      setEditingSiglaCell(null);
      setEditingLocationCell(null);
      onNotify(
        `Grade de ${teacher.name} restaurada para a versão original do professor!`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handlePermanentDeleteSlot(
    seg: SegmentKey,
    day: DayKey,
    slotId: string,
    slotLabel: string
  ) {
    const confirmed = window.confirm(
      `Excluir DEFINITIVAMENTE o horário ${getDayShort(day)} ${slotLabel} (${SEGMENTS[seg].shortName}) de "${teacher.name}"?\n\nEle será removido da grade e também da disponibilidade original enviada pelo professor (não voltará ao resetar).`
    );
    if (!confirmed) return;

    setSaving(true);
    try {
      await permanentlyDeleteTeacherSlot(teacher, seg, day, slotId);
      setDraftAvailability((prev) => {
        const next = cloneAvailability(prev);
        next[seg][day] = next[seg][day].filter((id) => id !== slotId);
        return next;
      });
      const key = makeSlotGroupKey(seg, day, slotId);
      setDraftSlotGroups((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setDraftSlotLocations((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      if (
        movingSource?.segment === seg &&
        movingSource?.day === day &&
        movingSource?.slotId === slotId
      ) {
        setMovingSource(null);
      }
      onNotify(
        `Horário ${getDayShort(day)} ${slotLabel} excluído definitivamente de ${teacher.name}.`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 backdrop-blur-xs"
      onClick={() => void handleCloseWithFlush()}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl bg-slate-50 shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-white border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">{teacher.name}</h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {teacher.subjects}
              </span>
              {differsFromOriginal && (
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  Ajustado pela coordenação
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Arraste horários para movimentar, adicione/edite salas ou restaure para a
              versão original — todas as mudanças são salvas automaticamente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetToOriginal}
              disabled={!differsFromOriginal || saving}
              title="Restaura exatamente os horários enviados originalmente pelo professor"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Resetar para versão do professor
            </button>
            <button
              type="button"
              onClick={async () => {
                await persistDraft({ silent: true });
                onEditMetadata(teacher);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              Editar dados
            </button>
            <button
              type="button"
              onClick={() => void handleCloseWithFlush()}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Barra de controles e legenda (imediatamente acima da grade) */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-xl border border-slate-300 bg-slate-50 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={handleDraftUndo}
                disabled={undoStack.length === 0 || saving}
                title="Voltar última alteração na grade (Ctrl+Z)"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Voltar</span>
                {undoStack.length > 0 && (
                  <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 leading-none">
                    {undoStack.length}
                  </span>
                )}
              </button>
              <span className="h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={handleDraftRedo}
                disabled={redoStack.length === 0 || saving}
                title="Refazer alteração desfeita (Ctrl+Y)"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  redoStack.length > 0
                    ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    : 'text-slate-700 hover:bg-white hover:shadow-2xs'
                }`}
              >
                <Redo2 className="h-3.5 w-3.5" />
                <span>Refazer</span>
                {redoStack.length > 0 && (
                  <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                    {redoStack.length}
                  </span>
                )}
              </button>
            </div>

            <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={restrictMoveToOriginal}
                onChange={(e) => setRestrictMoveToOriginal(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Restringir movimentação à disponibilidade oferecida pelo professor</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Na oferta do prof.
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
              Adicionado pela coord.
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-emerald-500 bg-emerald-50" />
              Oferecido (removido)
            </span>
          </div>
        </div>

        {/* Banner de modo Mover ativo */}
        {movingSource && (
          <div className="px-5 py-2.5 bg-indigo-600 text-white text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <ArrowLeftRight className="h-4 w-4 shrink-0" />
              Movendo{' '}
              <strong>
                {SEGMENTS[movingSource.segment].shortName} •{' '}
                {getDayShort(movingSource.day)} {movingSource.slotLabel}
              </strong>
              . Clique no horário de destino
              {restrictMoveToOriginal
                ? ' (destacados em verde conforme a disponibilidade do professor).'
                : ' em qualquer célula permitida.'}
            </span>
            <button
              type="button"
              onClick={() => setMovingSource(null)}
              className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold hover:bg-white/25 cursor-pointer"
            >
              Cancelar movimentação
            </button>
          </div>
        )}

        {/* Banner de edição rápida da Sigla do Grupo para o horário selecionado */}
        {editingSiglaCell && (
          <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-indigo-600" />
                Sigla do grupo para {SEGMENTS[editingSiglaCell.segment].shortName} •{' '}
                {getDayShort(editingSiglaCell.day)} {editingSiglaCell.slotLabel}:
              </span>
              <button
                type="button"
                onClick={() => setEditingSiglaCell(null)}
                className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(() => {
              const fakeTeacher = {
                groups: teacher.groups,
                slotGroups: draftSlotGroups,
              };
              const effectiveSigla = getSlotGroup(
                fakeTeacher,
                editingSiglaCell.segment,
                editingSiglaCell.day,
                editingSiglaCell.slotId
              );
              const explicitSigla = getExplicitSlotGroup(
                fakeTeacher,
                editingSiglaCell.segment,
                editingSiglaCell.day,
                editingSiglaCell.slotId
              );
              const explicitNoGrp = isSlotExplicitlyWithoutGroup(
                fakeTeacher,
                editingSiglaCell.segment,
                editingSiglaCell.day,
                editingSiglaCell.slotId
              );
              const tDefGroups = (teacher.groups ?? []).filter(
                (g) => g.trim() && !isNoGroupTag(g)
              );
              return (
                <GroupSiglaPicker
                  selectedSigla={effectiveSigla}
                  availableSiglas={availableGroupSiglas}
                  availableAgrupadas={agrupadaGrupoOptions.agrupadas}
                  availableGrupos={agrupadaGrupoOptions.grupos}
                  allowMultiple={isPhysicalEducationTeacher(teacher)}
                  isExplicitOverride={Boolean(explicitSigla)}
                  isExplicitNoGroup={explicitNoGrp}
                  hasTeacherDefaultGroup={tDefGroups.length > 0}
                  teacherDefaultLabel={tDefGroups.join(', ')}
                  onSelectSigla={handleAssignDraftSigla}
                  onRenameCatalogSigla={onRenameGroupSigla}
                  onDeleteCatalogSigla={onDeleteGroupSigla}
                  compact
                />
              );
            })()}
          </div>
        )}

        {/* Banner de edição rápida da Sala/Local apenas deste horário */}
        {editingLocationCell && (
          <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                Local/Sala específica para {SEGMENTS[editingLocationCell.segment].shortName} •{' '}
                {getDayShort(editingLocationCell.day)} {editingLocationCell.slotLabel}:
              </span>
              <button
                type="button"
                onClick={() => setEditingLocationCell(null)}
                className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(() => {
                const key = makeSlotGroupKey(
                  editingLocationCell.segment,
                  editingLocationCell.day,
                  editingLocationCell.slotId
                );
                const selectedRoom = draftSlotLocations[key] ?? '';
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAssignDraftLocation('')}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        !selectedRoom
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Padrão do professor
                      {(teacher.locations ?? []).length > 0
                        ? ` (${(teacher.locations ?? []).join(', ')})`
                        : ' (Sem local)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAssignDraftLocation(NO_ROOM_SLOT_VALUE)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        isNoRoomLocation(selectedRoom)
                          ? 'border-amber-500 bg-amber-100 text-amber-950 ring-2 ring-amber-400/50'
                          : 'border-dashed border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      Sem local (não ocupa sala)
                    </button>
                    {availableLocationTags.map((tag) => {
                      const active =
                        selectedRoom.toLowerCase() === tag.toLowerCase();
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleAssignDraftLocation(tag)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? 'border-emerald-700 bg-emerald-600 text-white shadow-xs'
                              : 'border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </>
                );
              })()}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newModalLocName.trim()) return;
                await handleAssignDraftLocation(newModalLocName);
                setNewModalLocName('');
              }}
              className="flex items-center gap-1.5 max-w-sm"
            >
              <input
                type="text"
                value={newModalLocName}
                onChange={(e) => setNewModalLocName(e.target.value)}
                placeholder="Outro local para este horário..."
                className="flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newModalLocName.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                Definir
              </button>
            </form>
          </div>
        )}

        {/* Corpo com segmentos e grades */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Seletor rápido de segmentos para coordenação adicionar/remover */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Segmentos ativos:</span>
            {SEGMENT_LIST.map((seg) => {
              const active = draftSegments.includes(seg.key);
              const orig = originalSegments.includes(seg.key);
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() => toggleSegment(seg.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? seg.badgeClasses
                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {active ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                  {seg.name}
                  {!orig && active && (
                    <span className="text-[10px] opacity-75">(Coord.)</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Local de aula (Tags) e Grupo(s) do professor */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                  Local de aula (Tags do professor)
                </span>
                <span className="text-[11px] text-slate-400">
                  Salvo automaticamente
                </span>
              </div>
              <LocationTagPicker
                selectedTags={teacher.locations ?? []}
                availableTags={availableLocationTags}
                onChangeTags={async (nextTags) => {
                  await updateTeacherLocations(teacher, nextTags);
                }}
                onCreateTag={onCreateLocationTag}
                onRenameCatalogTag={onRenameLocationTag}
                onDeleteCatalogTag={onDeleteLocationTag}
                compact
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Tag className="h-3.5 w-3.5 text-indigo-600" />
                  Agrupada e Grupo(s) do professor
                </span>
                <span className="text-[11px] text-slate-400">
                  Exibido ao lado do nome
                </span>
              </div>
              <TeacherGroupPicker
                selectedGroups={teacher.groups ?? []}
                availableSiglas={availableGroupSiglas}
                availableAgrupadas={agrupadaGrupoOptions.agrupadas}
                availableGrupos={agrupadaGrupoOptions.grupos}
                onChangeGroups={async (nextGroups) => {
                  const nextGroupString = nextGroups.join(', ');
                  const nextSlotGroups: SlotGroupMap = { ...draftSlotGroups };
                  let clearedCount = 0;
                  let firstOther = '';
                  if (nextGroupString.trim()) {
                    for (const seg of SEGMENT_LIST) {
                      for (const day of DAYS) {
                        for (const slotId of draftAvailability[seg.key]?.[day.key] ?? []) {
                          const slotKey = makeSlotGroupKey(seg.key, day.key, slotId);
                          if (draftSlotGroups[slotKey]?.trim()) continue;
                          const agConflict = findAgrupadaGrupoTimeConflict(
                            allTeachers,
                            { id: teacher.id, groups: teacher.groups, slotGroups: draftSlotGroups },
                            seg.key,
                            day.key,
                            slotId,
                            { overrideRawGroup: nextGroupString }
                          );
                          if (agConflict) {
                            nextSlotGroups[slotKey] = NO_GROUP_SLOT_VALUE;
                            clearedCount += 1;
                            if (!firstOther) firstOther = agConflict.otherTeacher.name;
                          }
                        }
                      }
                    }
                  }
                  const updated = await updateTeacherGroups(
                    teacher,
                    nextGroups,
                    clearedCount > 0 ? nextSlotGroups : undefined
                  );
                  if (clearedCount > 0) {
                    setDraftSlotGroups(nextSlotGroups);
                    onNotify(
                      `Grupo(s) "${nextGroups.join(', ')}" atribuído(s) (${clearedCount} horário(s) ficaram sem grupo para evitar sobreposição com ${firstOther}).`
                    );
                  } else {
                    onNotify(
                      nextGroups.length > 0
                        ? `Grupo(s) de ${teacher.name}: ${nextGroups.join(', ')}.`
                        : `Grupos removidos de ${teacher.name}.`
                    );
                  }
                  onRecordHistory?.(
                    `Grupos de ${teacher.name}`,
                    teacher,
                    updated
                  );
                }}
                onCreateSigla={onCreateGroupSigla}
                onRenameCatalogSigla={onRenameGroupSigla}
                onDeleteCatalogSigla={onDeleteGroupSigla}
                compact
              />
            </div>
          </div>

          {teacher.notes && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <strong className="text-slate-900">Observações do professor:</strong>{' '}
              {teacher.notes}
            </div>
          )}

          {/* Grades editáveis e arrastáveis */}
          {SEGMENT_LIST.filter((s) => draftSegments.includes(s.key)).map((segment) => {
            const count = countSegmentSlots(draftAvailability, segment.key);
            const origCount = countSegmentSlots(originalAvailability, segment.key);

            return (
              <div
                key={segment.key}
                data-image-capture
                className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden print-card"
              >
                <div
                  className={`px-4 py-3 border-b ${segment.accentBorder} ${segment.accentSoft} flex flex-wrap items-center justify-between gap-2`}
                >
                  <div className="flex items-center gap-2">
                    <h4 className={`text-sm font-bold ${segment.accentText}`}>
                      {segment.name}
                    </h4>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${segment.badgeClasses}`}
                    >
                      {count} ativos (original: {origCount})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 no-print">
                    <span className="text-[11px] text-slate-600 hidden sm:inline-flex flex-wrap items-center gap-1.5">
                      <span>
                        <ArrowLeftRight className="inline h-3 w-3" /> mover
                      </span>
                      <span>•</span>
                      <span>
                        <X className="inline h-3 w-3" /> remover
                      </span>
                      <span>•</span>
                      <span className="text-rose-700 font-medium">
                        <Trash2 className="inline h-3 w-3" /> excluir
                      </span>
                    </span>
                    <GridImageActions
                      fileBaseName={`professor-${teacher.name}-${segment.shortName}`}
                      title={`${teacher.name} - ${segment.name}`}
                      compact
                    />
                  </div>
                </div>

                <div className="overflow-x-auto print-scroll-reset">
                  {groupSlotsByPeriod(segment.slots).map((periodGroup, pIdx) => (
                    <div
                      key={periodGroup.key}
                      data-shift-block
                      data-shift-label={
                        periodGroup.label
                          ? `${segment.shortName}-${periodGroup.key}`
                          : segment.shortName
                      }
                      className="print-shift-break"
                    >
                      <table className="w-full table-fixed border-collapse min-w-[600px] print-table">
                        <thead className={pIdx === 0 ? '' : 'hidden print-shift-thead'}>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="py-2.5 px-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[92px] sm:w-[98px]">
                              Horário
                            </th>
                            {DAYS.map((day) => (
                              <th
                                key={day.key}
                                className="py-2.5 px-2 text-center text-xs font-bold text-slate-700"
                              >
                                {day.short}
                              </th>
                            ))}
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-slate-100">
                          {periodGroup.label &&
                            (periodGroup.key === 'manha' ||
                              periodGroup.key === 'tarde') && (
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
                                        {segment.key === 'fund2' &&
                                          ' (Dia de Dobra – só quarta)'}
                                      </>
                                    )}
                                  </span>
                                </td>
                              </tr>
                            )}

                          {periodGroup.slots.map((slot) => (
                            <tr key={slot.id} className={slot.note ? 'bg-indigo-50/20' : ''}>
                              <td className="py-2 px-2 align-middle">
                                <div className="text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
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
                                    <td key={day.key} className="py-1.5 px-1.5 text-center">
                                      <div className="flex h-11 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-100/70 text-slate-400">
                                        <Lock className="h-3.5 w-3.5 opacity-60" />
                                      </div>
                                    </td>
                                  );
                                }

                                const selected = isSelected(segment.key, day.key, slot.id);
                                const offered = isInOriginal(segment.key, day.key, slot.id);
                                const cellKey = `${segment.key}_${day.key}_${slot.id}`;
                                const isMovingThis =
                                  movingSource?.segment === segment.key &&
                                  movingSource?.day === day.key &&
                                  movingSource?.slotId === slot.id;
                                const isDragOver = dragOverKey === cellKey;

                                const moveConflict =
                                  movingSource &&
                                  movingSource.segment === segment.key &&
                                  !isMovingThis
                                    ? findTeacherMoveConflict(
                                        draftAvailability,
                                        movingSource.segment,
                                        movingSource.day,
                                        movingSource.slotId,
                                        segment.key,
                                        day.key,
                                        slot.id
                                      )
                                    : null;
                                const agConflict =
                                  movingSource &&
                                  movingSource.segment === segment.key &&
                                  !isMovingThis
                                    ? findAgrupadaGrupoTimeConflict(
                                        allTeachers,
                                        {
                                          id: teacher.id,
                                          groups: teacher.groups,
                                          slotGroups: draftSlotGroups,
                                        },
                                        segment.key,
                                        day.key,
                                        slot.id,
                                        {
                                          fromSegment: movingSource.segment,
                                          fromDay: movingSource.day,
                                          fromSlotId: movingSource.slotId,
                                        }
                                      )
                                    : !selected
                                      ? findAgrupadaGrupoTimeConflict(
                                          allTeachers,
                                          {
                                            id: teacher.id,
                                            groups: teacher.groups,
                                            slotGroups: draftSlotGroups,
                                          },
                                          segment.key,
                                          day.key,
                                          slot.id
                                        )
                                      : null;
                                const hasCellConflict = Boolean(
                                  moveConflict || agConflict
                                );

                                const isValidMoveTarget =
                                  movingSource &&
                                  movingSource.segment === segment.key &&
                                  !isMovingThis &&
                                  !moveConflict &&
                                  !agConflict &&
                                  (!restrictMoveToOriginal || offered);

                                const cellOverlaps = selected
                                  ? getCellOverlaps(
                                      overlaps,
                                      segment.key,
                                      day.key,
                                      slot.id
                                    )
                                  : [];
                                const hasOverlap = cellOverlaps.length > 0;

                                return (
                                  <td key={day.key} className="py-1.5 px-1.5 text-center">
                                    <div
                                      onDragOver={(e) => {
                                        if (isValidMoveTarget) {
                                          e.preventDefault();
                                          e.dataTransfer.dropEffect = 'move';
                                          setDragOverKey(cellKey);
                                        } else if (dragOverKey === cellKey) {
                                          setDragOverKey(null);
                                        }
                                      }}
                                      onDragLeave={() => {
                                        if (dragOverKey === cellKey) setDragOverKey(null);
                                      }}
                                      onDrop={(e) => {
                                        if (!isValidMoveTarget || !movingSource) return;
                                        e.preventDefault();
                                        executeMove(movingSource, day.key, slot.id);
                                      }}
                                      onClick={() => {
                                        if (movingSource) {
                                          handleCellClick(segment.key, day.key, slot.id);
                                          return;
                                        }
                                        if (!selected) {
                                          handleCellClick(segment.key, day.key, slot.id);
                                        }
                                      }}
                                      title={
                                        moveConflict
                                          ? `Bloqueado: professor já possui aula em ${SEGMENTS[moveConflict.segment].shortName} (${moveConflict.slot.label})`
                                          : agConflict
                                            ? `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(day.key)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName})`
                                            : selected
                                              ? offered
                                                ? 'Ativo (oferecido pelo professor) — escolha a sala abaixo ou arraste pela alça esquerda'
                                                : 'Adicionado pela coordenação (fora da oferta original) — escolha a sala abaixo ou arraste pela alça esquerda'
                                              : offered
                                                ? 'Oferecido pelo professor (atualmente removido) — clique para restaurar ou mova um horário para cá'
                                                : 'Fora da oferta original — clique para adicionar manualmente'
                                      }
                                      className={`group relative flex min-h-[48px] w-full flex-col items-stretch justify-center gap-1 rounded-xl border px-1.5 py-1 text-xs font-semibold transition-all ${
                                        isMovingThis
                                          ? 'border-indigo-500 bg-indigo-100 text-indigo-900 ring-2 ring-indigo-400 opacity-75'
                                          : hasCellConflict
                                            ? 'border-rose-300 bg-rose-50/70 text-rose-800 opacity-75 cursor-not-allowed'
                                            : isDragOver && isValidMoveTarget
                                              ? 'border-emerald-500 bg-emerald-100 text-emerald-900 ring-2 ring-emerald-400 scale-[1.02]'
                                            : selected
                                              ? hasOverlap
                                                ? 'border-amber-400 bg-amber-50 text-amber-900 ring-1 ring-amber-300'
                                                : offered
                                                  ? `${segment.accentBg} border-transparent ${segment.accentOnBg} shadow-2xs`
                                                  : 'border-sky-500 bg-sky-600 text-white shadow-2xs'
                                              : isValidMoveTarget
                                                ? offered
                                                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-300/80 animate-pulse cursor-pointer'
                                                  : 'border-indigo-300 bg-indigo-50/40 text-indigo-700 cursor-pointer'
                                                : offered
                                                  ? 'border-2 border-dashed border-emerald-400/80 bg-emerald-50/40 text-emerald-700 hover:bg-emerald-50 cursor-pointer'
                                                  : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:bg-slate-50 cursor-pointer'
                                      }`}
                                    >
                                      {selected ? (
                                        <div className="flex w-full flex-col gap-1">
                                          <div className="flex w-full items-center justify-between gap-1">
                                            <span
                                              draggable={selected}
                                              title="Arrastar para mover horário"
                                              onDragStart={(e) => {
                                                e.stopPropagation();
                                                e.dataTransfer.effectAllowed = 'move';
                                                setMovingSource({
                                                  segment: segment.key,
                                                  day: day.key,
                                                  slotId: slot.id,
                                                  slotLabel: slot.label,
                                                });
                                              }}
                                              onDragEnd={() => {
                                                setMovingSource(null);
                                                setDragOverKey(null);
                                              }}
                                              className="inline-flex items-center p-0.5 -ml-0.5 rounded hover:bg-black/15 cursor-grab active:cursor-grabbing shrink-0"
                                            >
                                              <GripVertical className="h-3.5 w-3.5 opacity-75" />
                                            </span>
                                            <span className="truncate flex items-center gap-1 text-[11px]">
                                              {hasOverlap && (
                                                <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                                              )}
                                              {(() => {
                                                const cellSigla = getSlotGroup(
                                                  {
                                                    groups: teacher.groups,
                                                    slotGroups: draftSlotGroups,
                                                  },
                                                  segment.key,
                                                  day.key,
                                                  slot.id
                                                );
                                                if (cellSigla) {
                                                  return <GroupTagBadge value={cellSigla} size="xs" />;
                                                }
                                                return offered ? 'Ativo' : 'Coord.';
                                              })()}
                                            </span>
                                            <div className="flex items-center gap-0.5 shrink-0">
                                            <button
                                              type="button"
                                              title="Definir local/sala específica apenas para este horário"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setEditingSiglaCell(null);
                                                const same =
                                                  editingLocationCell?.segment === segment.key &&
                                                  editingLocationCell?.day === day.key &&
                                                  editingLocationCell?.slotId === slot.id;
                                                setEditingLocationCell(
                                                  same
                                                    ? null
                                                    : {
                                                        segment: segment.key,
                                                        day: day.key,
                                                        slotId: slot.id,
                                                        slotLabel: slot.label,
                                                      }
                                                );
                                              }}
                                              className={`rounded p-0.5 cursor-pointer ${
                                                draftSlotLocations[
                                                  makeSlotGroupKey(
                                                    segment.key,
                                                    day.key,
                                                    slot.id
                                                  )
                                                ]
                                                  ? 'bg-emerald-200 text-emerald-950'
                                                  : 'hover:bg-black/15'
                                              }`}
                                            >
                                              <MapPin className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              title="Definir sigla do grupo desta aula"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setEditingLocationCell(null);
                                                const same =
                                                  editingSiglaCell?.segment === segment.key &&
                                                  editingSiglaCell?.day === day.key &&
                                                  editingSiglaCell?.slotId === slot.id;
                                                setEditingSiglaCell(
                                                  same
                                                    ? null
                                                    : {
                                                        segment: segment.key,
                                                        day: day.key,
                                                        slotId: slot.id,
                                                        slotLabel: slot.label,
                                                      }
                                                );
                                              }}
                                              className="rounded p-0.5 hover:bg-black/15 cursor-pointer"
                                            >
                                              <Tag className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              title="Mover este horário"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setMovingSource(
                                                  isMovingThis
                                                    ? null
                                                    : {
                                                        segment: segment.key,
                                                        day: day.key,
                                                        slotId: slot.id,
                                                        slotLabel: slot.label,
                                                      }
                                                );
                                              }}
                                              className="rounded p-0.5 hover:bg-black/15 cursor-pointer"
                                            >
                                              <ArrowLeftRight className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              title="Remover da grade (mantém na oferta original — pode restaurar ao resetar)"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                toggleSlot(segment.key, day.key, slot.id);
                                              }}
                                              className="rounded p-0.5 hover:bg-black/15 cursor-pointer"
                                            >
                                              <X className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              title="Excluir DEFINITIVAMENTE este horário do professor (não volta ao resetar)"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handlePermanentDeleteSlot(
                                                  segment.key,
                                                  day.key,
                                                  slot.id,
                                                  slot.label
                                                );
                                              }}
                                              className="rounded p-0.5 hover:bg-rose-600 hover:text-white cursor-pointer"
                                            >
                                              <Trash2 className="h-3 w-3" />
                                            </button>
                                            </div>
                                          </div>
                                          {(() => {
                                            const key = makeSlotGroupKey(
                                              segment.key,
                                              day.key,
                                              slot.id
                                            );
                                            const rawCellRoom =
                                              draftSlotLocations[key] ?? '';
                                            const explicitNoRoom =
                                              rawCellRoom !== '' &&
                                              isNoRoomLocation(rawCellRoom);
                                            const cellRoom = explicitNoRoom
                                              ? ''
                                              : rawCellRoom;
                                            const effCellRooms =
                                              getEffectiveSlotLocations(
                                                {
                                                  locations: (teacher.locations ?? []),
                                                  slotLocations:
                                                    draftSlotLocations,
                                                },
                                                segment.key,
                                                day.key,
                                                slot.id
                                              );
                                            const isNoRoom =
                                              effCellRooms.length === 0;
                                            return (
                                              <select
                                                aria-label={`Sala em ${day.short} ${slot.label}`}
                                                value={
                                                  explicitNoRoom
                                                    ? NO_ROOM_SLOT_VALUE
                                                    : cellRoom
                                                }
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onKeyDown={(e) => e.stopPropagation()}
                                                onChange={(e) => {
                                                  e.stopPropagation();
                                                  const val = e.target.value;
                                                  if (val === '__new__') {
                                                    setEditingSiglaCell(null);
                                                    setEditingLocationCell({
                                                      segment: segment.key,
                                                      day: day.key,
                                                      slotId: slot.id,
                                                      slotLabel: slot.label,
                                                    });
                                                    return;
                                                  }
                                                  pushUndoSnapshot();
                                                  const clean = val
                                                    .trim()
                                                    .replace(/\s+/g, ' ');
                                                  if (
                                                    clean === NO_ROOM_SLOT_VALUE ||
                                                    (clean &&
                                                      isNoRoomLocation(clean))
                                                  ) {
                                                    const hasDefaultLoc =
                                                      (teacher.locations ?? []).some(
                                                        (l) =>
                                                          l.trim() &&
                                                          !isNoRoomLocation(l)
                                                      );
                                                    setDraftSlotLocations(
                                                      (prev) => {
                                                        const next = {
                                                          ...prev,
                                                        };
                                                        if (hasDefaultLoc) {
                                                          next[key] =
                                                            NO_ROOM_SLOT_VALUE;
                                                        } else {
                                                          delete next[key];
                                                        }
                                                        return next;
                                                      }
                                                    );
                                                  } else if (clean) {
                                                    setDraftSlotLocations((prev) => ({
                                                      ...prev,
                                                      [key]: clean,
                                                    }));
                                                  } else {
                                                    setDraftSlotLocations((prev) => {
                                                      const next = { ...prev };
                                                      delete next[key];
                                                      return next;
                                                    });
                                                  }
                                                }}
                                                title={
                                                  isNoRoom
                                                    ? 'Disponível neste horário, mas sem sala (não ocupa local, precisa definir uma sala)'
                                                    : cellRoom
                                                      ? `Sala deste horário: ${cellRoom}`
                                                      : 'Escolher sala específica para este horário'
                                                }
                                                className={`print:hidden w-full rounded border px-1 py-0.5 text-[10px] font-semibold cursor-pointer focus:outline-none ${
                                                  isNoRoom
                                                    ? 'border-amber-400 bg-amber-100/95 text-amber-950 font-bold'
                                                    : cellRoom
                                                      ? 'border-emerald-300 bg-white/95 text-emerald-950 font-bold'
                                                      : 'border-white/30 bg-white/80 text-slate-800'
                                                }`}
                                              >
                                                <option value="">
                                                  {(teacher.locations ?? []).filter(
                                                    (l) =>
                                                      l.trim() &&
                                                      !isNoRoomLocation(l)
                                                  ).length > 0
                                                    ? `Padrão (${(teacher.locations ?? [])
                                                        .filter(
                                                          (l) =>
                                                            l.trim() &&
                                                            !isNoRoomLocation(l)
                                                        )
                                                        .join(', ')})`
                                                    : 'Sem local / Sem sala (definir)'}
                                                </option>
                                                <option
                                                  value={NO_ROOM_SLOT_VALUE}
                                                >
                                                  Sem local (não ocupa sala)
                                                </option>
                                                {availableLocationTags.map((tag) => (
                                                  <option key={tag} value={tag}>
                                                    {tag}
                                                  </option>
                                                ))}
                                                {cellRoom &&
                                                  !availableLocationTags.some(
                                                    (tag) =>
                                                      tag.toLowerCase() ===
                                                      cellRoom.toLowerCase()
                                                  ) && (
                                                    <option value={cellRoom}>
                                                      {cellRoom}
                                                    </option>
                                                  )}
                                                <option value="__new__">+ Nova sala...</option>
                                              </select>
                                            );
                                          })()}
                                        </div>
                                      ) : offered && !isValidMoveTarget ? (
                                        <div className="flex w-full items-center justify-between gap-1 px-0.5">
                                          <span className="text-[10px] font-medium truncate">
                                            Oferecido
                                          </span>
                                          <button
                                            type="button"
                                            title="Excluir DEFINITIVAMENTE da oferta original do professor"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handlePermanentDeleteSlot(
                                                segment.key,
                                                day.key,
                                                slot.id,
                                                slot.label
                                              );
                                            }}
                                            className="rounded p-0.5 text-rose-500 hover:bg-rose-100 hover:text-rose-700 cursor-pointer shrink-0"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] font-medium truncate">
                                          {isValidMoveTarget
                                            ? offered
                                              ? 'Mover p/ cá'
                                              : 'Mover aqui'
                                            : '+ Adicionar'}
                                        </span>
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

        {/* Rodapé de confirmação (salvamento automático) */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs flex items-center gap-1.5">
            {saving ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                <Save className="h-3.5 w-3.5 animate-pulse" />
                Salvando alterações automaticamente...
              </span>
            ) : hasUnsavedChanges ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                <Save className="h-3.5 w-3.5" />
                Sincronizando alterações...
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                Todas as alterações foram salvas automaticamente.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer shadow-xs"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar agora e fechar
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCloseWithFlush()}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 transition cursor-pointer"
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
