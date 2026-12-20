import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  CloudOff,
  Database,
  DoorOpen,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderUp,
  GripVertical,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunset,
  Tag,
  Trash2,
  Undo2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  DAYS,
  DEFAULT_GROUP_SIGLAS,
  DEFAULT_LOCATION_TAGS,
  SEGMENTS,
  SEGMENT_LIST,
  SUBJECT_COLOR_LEGEND,
  type CellColorMode,
  type CellLabelMode,
  type DayKey,
  NO_GROUP_SLOT_VALUE,
  NO_ROOM_SLOT_VALUE,
  type OverlapConflict,
  type PatioScheduleEntry,
  type SegmentKey,
  type SlotGroupMap,
  type TeacherRecord,
  cloneAvailability,
  countTotalSlots,
  detectOverlaps,
  detectRoomConflicts,
  extractAgrupadasAndGrupos,
  findAgrupadaGrupoTimeConflict,
  findTeacherMoveConflict,
  getAllTeacherLocations,
  getCellDisplayLabel,
  getCellOverlaps,
  getCellRoomConflicts,
  getDayLabel,
  getDayShort,
  getEffectiveSlotLocations,
  getExplicitSlotGroup,
  getExplicitSlotLocation,
  getLocationColorTheme,
  getLocationTagClasses,
  getOriginalAvailability,
  getSlotGroup,
  getSlotLocationOccupancy,
  getSubjectColorTheme,
  getTeacherRoomConflictsForCell,
  groupSlotsByPeriod,
  isNoGroupTag,
  isNoRoomLocation,
  isPhysicalEducationTeacher,
  isSlotAllowedOnDay,
  isSlotExplicitlyWithoutGroup,
  isSlotExplicitlyWithoutRoom,
  isTeacherModifiedByAdmin,
  makeSlotGroupKey,
  parseGroupTagParts,
  slotMatchesAgrupadaGrupoFilter,
  splitGroupTags,
  teacherMatchesAgrupadaGrupoFilter,
  teacherSlotMatchesLocation,
} from '../data/schedules';
import { GridImageActions } from './GridImageActions';
import {
  addCustomLocationTag,
  addGroupSigla,
  addTeacherSlot,
  clearAllTeacherGroups,
  deletePatioScheduleEntry,
  deleteTeacher,
  getAdminPassword,
  getUnsyncedLocalSummary,
  importTeachersBatch,
  isFirebaseConfigured,
  moveTeacherSlot,
  permanentlyDeleteTeacherSlot,
  removeAgrupada,
  removeGroupSigla,
  removeGrupo,
  removeLocationTag,
  removeTeacherSlot,
  renameAgrupada,
  renameGroupSigla,
  renameGrupo,
  renameLocationTag,
  resetTeacherToOriginal,
  restoreDefaultLocationTags,
  saveAdminPreferences,
  saveTeacher,
  seedDemoTeachers,
  setCustomAdminPassword,
  setEnabledGroupSiglas,
  setTeacherSlotGroup,
  setTeacherSlotLocation,
  subscribeAdminPreferences,
  subscribeEnabledGroupSiglas,
  subscribeGroupSiglas,
  subscribeLocationTags,
  subscribePatioSchedules,
  syncLocalBackupToFirestore,
  updateTeacherGroups,
  updateTeacherLocations,
  upsertPatioScheduleEntries,
} from '../services/storage';
import {
  exportExcelByGrid,
  exportExcelByLocation,
  exportExcelByTeacher,
  exportToCsv,
  exportToExcel,
  exportToJsonBackup,
} from '../services/exportUtils';
import {
  type MultiExcelParseResult,
  type ParsedExcelResult,
  downloadExcelTemplate,
  extractFilesFromDataTransfer,
  filterSpreadsheetFiles,
  mergeImportedIntoExisting,
  mergeParsedExcelBatches,
  parseMultipleExcelFiles,
} from '../services/importExcel';
import { AdminTeacherScheduleModal } from './AdminTeacherScheduleModal';
import {
  AdminByLocationView,
  AdminByTeacherView,
  teacherActsInSegment,
} from './AdminScheduleViews';
import { AdminFreeLocationsView } from './AdminFreeLocationsView';
import { AdminPatioAgrupadasView } from './AdminPatioAgrupadasView';
import { GroupSiglaPicker, TeacherGroupPicker } from './GroupSiglaPicker';
import { AgrupadaGrupoFilterBar, GroupTagBadge } from './GroupTagBadge';
import { LocationTagPicker } from './LocationTagPicker';

interface AdminDashboardProps {
  teachers: TeacherRecord[];
  isAuthenticated: boolean;
  onLogin: () => void;
  onLogout?: () => void;
  onEditTeacher: (teacher: TeacherRecord) => void;
}

type AdminTab =
  | 'consolidated'
  | 'by_teacher'
  | 'by_location'
  | 'free_locations'
  | 'patio_agrupadas'
  | 'teachers'
  | 'exports';

interface MatrixDragState {
  teacherId: string;
  segment: SegmentKey;
  fromDay: DayKey;
  fromSlotId: string;
}

export function AdminDashboard({
  teachers,
  isAuthenticated,
  onLogin,
  onEditTeacher,
}: AdminDashboardProps) {
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [adminPrefsInit] = useState<{
    activeTab?: AdminTab;
    selectedViewTeacherId?: string;
    matrixSegment?: SegmentKey;
    restrictDragToOriginal?: boolean;
    cellLabelMode?: CellLabelMode;
    cellColorMode?: CellColorMode;
    showFreeSpaces?: boolean;
    showWithoutGroup?: boolean;
    showWithoutRoom?: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem('gradedocente_admin_prefs_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const [activeTab, setActiveTab] = useState<AdminTab>(
    adminPrefsInit.activeTab ?? 'consolidated'
  );
  const [selectedViewTeacherId, setSelectedViewTeacherId] = useState<string>(
    adminPrefsInit.selectedViewTeacherId ?? ''
  );
  const [matrixSegment, setMatrixSegment] = useState<SegmentKey>(
    adminPrefsInit.matrixSegment ?? 'infantil'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<SegmentKey | 'all'>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [selectedAgrupadas, setSelectedAgrupadas] = useState<string[]>([]);
  const [selectedGrupos, setSelectedGrupos] = useState<string[]>([]);

  // Tags de locais de aula (catálogo padrão + novas tags criadas pela coordenação)
  const [catalogTags, setCatalogTags] = useState<string[]>(DEFAULT_LOCATION_TAGS);
  const [, setCustomLocationTags] = useState<string[]>([]);
  const [editingTagsTeacherId, setEditingTagsTeacherId] = useState<string | null>(null);
  const [editingGroupsTeacherId, setEditingGroupsTeacherId] = useState<string | null>(null);
  const [editingGroupTag, setEditingGroupTag] = useState<string | null>(null);
  const [newGlobalTag, setNewGlobalTag] = useState('');
  const [locMenuOpen, setLocMenuOpen] = useState(false);
  const locMenuRef = useRef<HTMLDivElement | null>(null);
  const [newMenuLocation, setNewMenuLocation] = useState('');
  const [editingCatalogLoc, setEditingCatalogLoc] = useState<string | null>(null);
  const [editingCatalogLocName, setEditingCatalogLocName] = useState('');
  const [renamingCatalogBusy, setRenamingCatalogBusy] = useState(false);

  useEffect(() => {
    return subscribeLocationTags((allTags, custom) => {
      setCatalogTags(allTags);
      setCustomLocationTags(custom);
    });
  }, []);

  const [patioEntries, setPatioEntries] = useState<PatioScheduleEntry[]>([]);

  useEffect(() => {
    return subscribePatioSchedules(setPatioEntries);
  }, []);

  const allAvailableLocationTags = useMemo(() => {
    const seen = new Set<string>();
    const combined: string[] = [];
    const add = (raw: string) => {
      const clean = raw.trim().replace(/\s+/g, ' ');
      if (!clean || isNoRoomLocation(clean)) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(clean);
      }
    };
    catalogTags.forEach(add);
    teachers.forEach((t) => getAllTeacherLocations(t).forEach(add));
    return combined;
  }, [catalogTags, teachers]);

  // Siglas de grupos/turmas cadastradas na página pela coordenação
  const [catalogGroupSiglas, setCatalogGroupSiglas] = useState<string[]>(
    DEFAULT_GROUP_SIGLAS
  );
  const [enabledGroupSiglas, setEnabledGroupSiglasState] = useState<string[]>(
    DEFAULT_GROUP_SIGLAS
  );
  const [siglaMenuOpen, setSiglaMenuOpen] = useState(false);
  const siglaMenuRef = useRef<HTMLDivElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [newPageSigla, setNewPageSigla] = useState('');
  const [editingCatalogSigla, setEditingCatalogSigla] = useState<string | null>(null);
  const [editingCatalogSiglaName, setEditingCatalogSiglaName] = useState('');
  const [renamingSiglaBusy, setRenamingSiglaBusy] = useState(false);
  const [cellSiglaTeacherId, setCellSiglaTeacherId] = useState<string | null>(null);
  const [cellSlotLocTeacherId, setCellSlotLocTeacherId] = useState<string | null>(null);
  const [newCellSlotLocation, setNewCellSlotLocation] = useState('');

  useEffect(() => {
    const unsubCatalog = subscribeGroupSiglas((siglas) => {
      setCatalogGroupSiglas(siglas);
    });
    const unsubEnabled = subscribeEnabledGroupSiglas((siglas) => {
      setEnabledGroupSiglasState(siglas);
    });
    return () => {
      unsubCatalog();
      unsubEnabled();
    };
  }, []);

  useEffect(() => {
    if (!siglaMenuOpen && !exportMenuOpen && !locMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (siglaMenuRef.current && !siglaMenuRef.current.contains(e.target as Node)) {
        setSiglaMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
      if (locMenuRef.current && !locMenuRef.current.contains(e.target as Node)) {
        setLocMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setSiglaMenuOpen(false);
        setExportMenuOpen(false);
        setLocMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [siglaMenuOpen, exportMenuOpen, locMenuOpen]);

  const allAvailableGroupSiglas = useMemo(() => {
    const seen = new Set<string>();
    const combined: string[] = [];
    const add = (raw: string) => {
      for (const part of splitGroupTags(raw)) {
        const clean = part.trim().replace(/\s+/g, ' ');
        if (!clean || isNoGroupTag(clean)) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          combined.push(clean);
        }
      }
    };
    catalogGroupSiglas.forEach(add);
    teachers.forEach((t) => {
      (t.groups ?? []).forEach(add);
      Object.values(t.slotGroups ?? {}).forEach(add);
      Object.values(t.originalSlotGroups ?? {}).forEach(add);
    });
    return combined.sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [catalogGroupSiglas, teachers]);

  const activeGroupSiglas = useMemo(() => {
    const enabledSet = new Set(
      enabledGroupSiglas.map((s) => s.trim().toLowerCase()).filter(Boolean)
    );
    return allAvailableGroupSiglas.filter((s) => enabledSet.has(s.toLowerCase()));
  }, [allAvailableGroupSiglas, enabledGroupSiglas]);

  const agrupadaGrupoOptions = useMemo(
    () => extractAgrupadasAndGrupos(teachers, allAvailableGroupSiglas),
    [teachers, allAvailableGroupSiglas]
  );

  // Drag-and-drop na grade consolidada e por local
  const [matrixDrag, setMatrixDrag] = useState<MatrixDragState | null>(null);
  const [matrixDragOverKey, setMatrixDragOverKey] = useState<string | null>(null);
  const [restrictDragToOriginal, setRestrictDragToOriginal] = useState<boolean>(
    adminPrefsInit.restrictDragToOriginal ?? true
  );
  const [cellLabelMode, setCellLabelMode] = useState<CellLabelMode>(
    adminPrefsInit.cellLabelMode ?? 'teacher'
  );
  const [cellColorMode, setCellColorMode] = useState<CellColorMode>(
    adminPrefsInit.cellColorMode ?? 'subject'
  );
  const [showFreeSpaces, setShowFreeSpaces] = useState<boolean>(
    adminPrefsInit.showFreeSpaces ?? true
  );
  const [showWithoutGroup, setShowWithoutGroup] = useState<boolean>(
    adminPrefsInit.showWithoutGroup ?? true
  );
  const [showWithoutRoom, setShowWithoutRoom] = useState<boolean>(
    adminPrefsInit.showWithoutRoom ?? true
  );

  const applyingCloudPrefsRef = useRef(false);
  const prefsReadyToPushRef = useRef(false);
  const lastLocalPrefEditAtRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      prefsReadyToPushRef.current = true;
    }, 600);
    const unsub = subscribeAdminPreferences((cloudPrefs) => {
      if (Date.now() - lastLocalPrefEditAtRef.current < 1500) {
        return;
      }
      applyingCloudPrefsRef.current = true;
      if (cloudPrefs.matrixSegment) setMatrixSegment(cloudPrefs.matrixSegment);
      if (typeof cloudPrefs.restrictDragToOriginal === 'boolean') {
        setRestrictDragToOriginal(cloudPrefs.restrictDragToOriginal);
      }
      if (cloudPrefs.cellLabelMode) setCellLabelMode(cloudPrefs.cellLabelMode);
      if (cloudPrefs.cellColorMode) setCellColorMode(cloudPrefs.cellColorMode);
      if (typeof cloudPrefs.showFreeSpaces === 'boolean') {
        setShowFreeSpaces(cloudPrefs.showFreeSpaces);
      }
      if (typeof cloudPrefs.showWithoutGroup === 'boolean') {
        setShowWithoutGroup(cloudPrefs.showWithoutGroup);
      }
      if (typeof cloudPrefs.showWithoutRoom === 'boolean') {
        setShowWithoutRoom(cloudPrefs.showWithoutRoom);
      }
      window.setTimeout(() => {
        applyingCloudPrefsRef.current = false;
      }, 0);
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        'gradedocente_admin_prefs_v1',
        JSON.stringify({
          activeTab,
          selectedViewTeacherId,
          matrixSegment,
          restrictDragToOriginal,
          cellLabelMode,
          cellColorMode,
          showFreeSpaces,
          showWithoutGroup,
          showWithoutRoom,
        })
      );
    } catch {
      // Ignore storage quota errors
    }

    if (!isFirebaseConfigured || applyingCloudPrefsRef.current || !prefsReadyToPushRef.current) {
      return;
    }
    lastLocalPrefEditAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      void saveAdminPreferences({
        matrixSegment,
        restrictDragToOriginal,
        cellLabelMode,
        cellColorMode,
        showFreeSpaces,
        showWithoutGroup,
        showWithoutRoom,
      }).catch((err) => {
        console.error('Erro ao salvar preferências na nuvem:', err);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    selectedViewTeacherId,
    matrixSegment,
    restrictDragToOriginal,
    cellLabelMode,
    cellColorMode,
    showFreeSpaces,
    showWithoutGroup,
    showWithoutRoom,
  ]);

  const [syncingLocalToCloud, setSyncingLocalToCloud] = useState(false);
  const unsyncedLocalSummary = useMemo(() => {
    if (!isFirebaseConfigured) {
      return { unsyncedTeachers: [], localCustomTagsCount: 0, localGroupSiglasCount: 0 };
    }
    return getUnsyncedLocalSummary(teachers);
  }, [teachers, syncingLocalToCloud]);

  async function handleSyncLocalBackupToCloud() {
    if (!isFirebaseConfigured || syncingLocalToCloud) return;
    setSyncingLocalToCloud(true);
    try {
      const existingIds = new Set(teachers.map((t) => t.id));
      const res = await syncLocalBackupToFirestore({ existingCloudIds: existingIds });
      if (res.failed > 0) {
        showToast(
          `${res.imported} professor(es) enviados para a Nuvem (${res.failed} falharam).`
        );
      } else if (res.imported > 0) {
        showToast(
          `${res.imported} professor(es) e configurações deste navegador enviados para a Nuvem!`
        );
      } else {
        showToast('Configurações locais sincronizadas com a Nuvem!');
      }
    } catch (err) {
      console.error('Erro ao enviar dados locais para a nuvem:', err);
      showToast('Erro ao enviar dados locais para a Nuvem. Verifique sua conexão.');
    } finally {
      setSyncingLocalToCloud(false);
    }
  }

  // Modais reativos (buscam sempre o estado atualizado de `teachers`)
  const [selectedCellRef, setSelectedCellRef] = useState<{
    segment: SegmentKey;
    day: DayKey;
    slotId: string;
    preferredLocation?: string;
    locationKeyFilter?: string;
    locationKeysFilter?: string[];
    focusTeacherId?: string;
    useFilters?: boolean;
  } | null>(null);
  const [manageTeacherId, setManageTeacherId] = useState<string | null>(null);

  // Tooltip instantâneo ao passar o mouse sobre o nome do professor (mostra local de aula, sigla e alertas)
  const [hoveredTeacherTip, setHoveredTeacherTip] = useState<{
    teacher: TeacherRecord;
    groupSigla?: string;
    cellContext?: { segment: SegmentKey; day: DayKey; slotId: string };
    x: number;
    y: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  function showTeacherLocationTip(
    teacher: TeacherRecord,
    e: React.MouseEvent<HTMLElement>,
    groupSigla?: string,
    cellContext?: { segment: SegmentKey; day: DayKey; slotId: string }
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const clampedX = Math.max(130, Math.min(window.innerWidth - 130, centerX));
    const showBelow = rect.top < 110;
    setHoveredTeacherTip({
      teacher,
      groupSigla: groupSigla?.trim() || undefined,
      cellContext,
      x: clampedX,
      y: showBelow ? rect.bottom + 8 : rect.top - 8,
      placement: showBelow ? 'bottom' : 'top',
    });
  }

  function hideTeacherLocationTip() {
    setHoveredTeacherTip(null);
  }

  // Histórico de Desfazer (Voltar) e Refazer mudanças da coordenação
  interface AdminHistoryEntry {
    label: string;
    before: TeacherRecord;
    after: TeacherRecord;
  }
  const [undoStack, setUndoStack] = useState<AdminHistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<AdminHistoryEntry[]>([]);
  const [applyingHistory, setApplyingHistory] = useState(false);

  function cloneTeacherSnapshot(t: TeacherRecord): TeacherRecord {
    return {
      ...t,
      locations: [...(t.locations ?? [])],
      segments: [...t.segments],
      availability: cloneAvailability(t.availability),
      originalSegments: t.originalSegments ? [...t.originalSegments] : [...t.segments],
      originalAvailability: t.originalAvailability
        ? cloneAvailability(t.originalAvailability)
        : cloneAvailability(t.availability),
      slotGroups: { ...(t.slotGroups ?? {}) },
      originalSlotGroups: { ...(t.originalSlotGroups ?? {}) },
      slotLocations: { ...(t.slotLocations ?? {}) },
      originalSlotLocations: { ...(t.originalSlotLocations ?? {}) },
    };
  }

  function recordAdminChange(
    label: string,
    before: TeacherRecord,
    after: TeacherRecord
  ) {
    setUndoStack((prev) => [
      ...prev.slice(-39),
      {
        label,
        before: cloneTeacherSnapshot(before),
        after: cloneTeacherSnapshot(after),
      },
    ]);
    setRedoStack([]);
  }

  async function handleUndo() {
    if (applyingHistory || undoStack.length === 0) return;
    const entry = undoStack[undoStack.length - 1];
    setApplyingHistory(true);
    try {
      await saveTeacher(cloneTeacherSnapshot(entry.before), { source: 'admin' });
      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev.slice(-39), entry]);
      showToast(`Desfeito: ${entry.label}`);
    } finally {
      setApplyingHistory(false);
    }
  }

  async function handleRedo() {
    if (applyingHistory || redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1];
    setApplyingHistory(true);
    try {
      await saveTeacher(cloneTeacherSnapshot(entry.after), { source: 'admin' });
      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev.slice(-39), entry]);
      showToast(`Refeito: ${entry.label}`);
    } finally {
      setApplyingHistory(false);
    }
  }

  useEffect(() => {
    if (!isAuthenticated || manageTeacherId) return;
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
        if (e.shiftKey) {
          void handleRedo();
        } else {
          void handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        void handleRedo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Controles internos do modal da célula (mover/adicionar professor)
  const [cellMoveTeacherId, setCellMoveTeacherId] = useState<string | null>(null);
  const [cellMoveTarget, setCellMoveTarget] = useState<string>('');
  const [cellAddTeacherId, setCellAddTeacherId] = useState<string>('');
  const [cellAddLocation, setCellAddLocation] = useState<string>('');
  const [cellAddNewRoomOpen, setCellAddNewRoomOpen] = useState<boolean>(false);
  const [cellAddNewRoomName, setCellAddNewRoomName] = useState<string>('');

  // Importação em lote de planilhas Excel (grupo de arquivos ou pasta inteira)
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [excelPreview, setExcelPreview] = useState<{
    batches: Array<{ fileName: string; parsed: ParsedExcelResult }>;
    merged: MultiExcelParseResult;
  } | null>(null);
  const [excelImportMode, setExcelImportMode] = useState<'merge' | 'replace_imported'>(
    'merge'
  );
  const [readingExcelFiles, setReadingExcelFiles] = useState(false);
  const [excelDropActive, setExcelDropActive] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);

  // Configurações / feedback
  const [newPassword, setNewPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const excelFolderInputRef = useRef<HTMLInputElement | null>(null);

  async function handleCreateLocationTag(tagName: string) {
    const clean = tagName.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    await addCustomLocationTag(clean);
    showToast(`Local "${clean}" adicionado e disponível para uso!`);
  }

  async function handleRenameLocationTag(oldTag: string, newTag: string) {
    const oldClean = oldTag.trim().replace(/\s+/g, ' ');
    const newClean = newTag.trim().replace(/\s+/g, ' ');
    if (!oldClean || !newClean || oldClean === newClean) return;
    try {
      const finalName = await renameLocationTag(oldClean, newClean, teachers);
      if (locationFilter.toLowerCase() === oldClean.toLowerCase()) {
        setLocationFilter(finalName);
      }
      showToast(`Local "${oldClean}" renomeado para "${finalName}" em todo o sistema!`);
    } catch (err) {
      console.error('Erro ao renomear local:', err);
      showToast('Erro ao renomear local na Nuvem. Tente novamente.');
    }
  }

  async function handleRemoveLocationTag(tagName: string) {
    const clean = tagName.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const low = clean.toLowerCase();
    const affectedCount = teachers.filter(
      (t) =>
        (t.locations ?? []).some((l) => l.trim().toLowerCase() === low) ||
        Object.values(t.slotLocations ?? {}).some(
          (l) => l.trim().toLowerCase() === low
        )
    ).length;

    if (
      affectedCount > 0 &&
      !window.confirm(
        `O local "${clean}" está vinculado a ${affectedCount} ${affectedCount === 1 ? 'professor' : 'professores'}.\n\nDeseja apagar esta tag do catálogo e desvincular desses professores?`
      )
    ) {
      return;
    }

    await removeLocationTag(clean, teachers);
    if (locationFilter.toLowerCase() === low) {
      setLocationFilter('all');
    }
    showToast(`Local "${clean}" apagado do catálogo.`);
  }

  async function handleRestoreDefaultLocationTags() {
    await restoreDefaultLocationTags();
    showToast('Locais padrão restaurados no catálogo.');
  }

  async function handleCreateGroupSigla(sigla: string) {
    const clean = sigla.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    await addGroupSigla(clean);
    showToast(`Sigla de grupo "${clean}" inserida e selecionada para uso!`);
  }

  async function handleRenameGroupSigla(oldSigla: string, newSigla: string) {
    const oldClean = oldSigla.trim().replace(/\s+/g, ' ');
    const newClean = newSigla.trim().replace(/\s+/g, ' ');
    if (!oldClean || !newClean || oldClean === newClean) return;
    try {
      const finalName = await renameGroupSigla(oldClean, newClean, teachers);
      showToast(`Tag "${oldClean}" alterada para "${finalName}" em todo o sistema!`);
    } catch (err) {
      console.error('Erro ao editar tag de grupo:', err);
      showToast('Erro ao editar tag na Nuvem. Tente novamente.');
    }
  }

  async function handleRemoveGroupSigla(sigla: string) {
    const clean = sigla.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const low = clean.toLowerCase();
    const matchesTag = (val: string) =>
      val
        .split(',')
        .map((p) => p.trim().replace(/\s+/g, ' ').toLowerCase())
        .filter(Boolean)
        .some((p) => p === low);

    const affectedCount = teachers.filter(
      (t) =>
        (t.groups ?? []).some(matchesTag) ||
        Object.values(t.slotGroups ?? {}).some(matchesTag)
    ).length;

    if (
      affectedCount > 0 &&
      !window.confirm(
        `A tag "${clean}" está vinculada a ${affectedCount} ${affectedCount === 1 ? 'professor' : 'professores'}.\n\nDeseja apagar esta tag do catálogo e desvincular desses professores e horários?`
      )
    ) {
      return;
    }

    await removeGroupSigla(clean, teachers);
    showToast(`Tag "${clean}" apagada do catálogo.`);
  }

  async function handleRenameAgrupada(oldAg: string, newAg: string) {
    const oldClean = oldAg.trim().replace(/\s+/g, ' ');
    const newClean = newAg.trim().replace(/\s+/g, ' ');
    if (!oldClean || !newClean || oldClean === newClean) return;
    try {
      const finalName = await renameAgrupada(oldClean, newClean, teachers);
      setSelectedAgrupadas((prev) =>
        Array.from(
          new Set(
            prev.map((x) =>
              x.trim().toLowerCase() === oldClean.toLowerCase() ? finalName : x
            )
          )
        )
      );
      showToast(`Agrupada "${oldClean}" alterada para "${finalName}" em todo o sistema!`);
    } catch (err) {
      console.error('Erro ao editar agrupada:', err);
      showToast('Erro ao editar agrupada na Nuvem. Tente novamente.');
    }
  }

  async function handleDeleteAgrupada(agrupada: string) {
    const clean = agrupada.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const low = clean.toLowerCase();
    const matchesAg = (raw: string) =>
      raw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .some((tag) => parseGroupTagParts(tag).agrupada.toLowerCase() === low);

    const affectedCount = teachers.filter(
      (t) =>
        (t.groups ?? []).some(matchesAg) ||
        Object.values(t.slotGroups ?? {}).some(matchesAg)
    ).length;

    if (
      affectedCount > 0 &&
      !window.confirm(
        `A agrupada "${clean}" está vinculada a ${affectedCount} ${affectedCount === 1 ? 'professor' : 'professores'}.\n\nDeseja apagar esta agrupada (e suas tags vinculadas) do catálogo e desvincular desses professores e horários?`
      )
    ) {
      return;
    }

    await removeAgrupada(clean, teachers);
    setSelectedAgrupadas((prev) =>
      prev.filter((x) => x.trim().toLowerCase() !== low)
    );
    showToast(`Agrupada "${clean}" apagada do sistema.`);
  }

  async function handleRenameGrupo(oldGr: string, newGr: string) {
    const oldClean = oldGr.trim().replace(/\s+/g, ' ');
    const newClean = newGr.trim().replace(/\s+/g, ' ');
    if (!oldClean || !newClean || oldClean === newClean) return;
    try {
      const finalName = await renameGrupo(oldClean, newClean, teachers);
      setSelectedGrupos((prev) =>
        Array.from(
          new Set(
            prev.map((x) =>
              x.trim().toLowerCase() === oldClean.toLowerCase() ? finalName : x
            )
          )
        )
      );
      showToast(`Grupo "${oldClean}" alterado para "${finalName}" em todo o sistema!`);
    } catch (err) {
      console.error('Erro ao editar grupo:', err);
      showToast('Erro ao editar grupo na Nuvem. Tente novamente.');
    }
  }

  async function handleDeleteGrupo(grupo: string) {
    const clean = grupo.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    const low = clean.toLowerCase();
    const matchesGr = (raw: string) =>
      raw
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .some((tag) => parseGroupTagParts(tag).grupo.toLowerCase() === low);

    const affectedCount = teachers.filter(
      (t) =>
        (t.groups ?? []).some(matchesGr) ||
        Object.values(t.slotGroups ?? {}).some(matchesGr)
    ).length;

    if (
      affectedCount > 0 &&
      !window.confirm(
        `O grupo "${clean}" está vinculado a ${affectedCount} ${affectedCount === 1 ? 'professor' : 'professores'}.\n\nDeseja apagar este grupo e remover as tags vinculadas a ele?`
      )
    ) {
      return;
    }

    await removeGrupo(clean, teachers);
    setSelectedGrupos((prev) =>
      prev.filter((x) => x.trim().toLowerCase() !== low)
    );
    showToast(`Grupo "${clean}" apagado do sistema.`);
  }

  async function handleToggleEnabledSigla(sigla: string) {
    const key = sigla.trim().toLowerCase();
    const isCurrentlyEnabled = activeGroupSiglas.some(
      (s) => s.toLowerCase() === key
    );
    const next = isCurrentlyEnabled
      ? activeGroupSiglas.filter((s) => s.toLowerCase() !== key)
      : [...activeGroupSiglas, sigla];
    await setEnabledGroupSiglas(next);
  }

  async function handleSelectAllEnabledSiglas() {
    await setEnabledGroupSiglas(allAvailableGroupSiglas);
  }

  async function handleClearEnabledSiglas() {
    await setEnabledGroupSiglas([]);
  }

  async function handleClearAllTeacherGroupsGlobal() {
    const affectedCount = teachers.filter(
      (t) =>
        (t.groups ?? []).some((g) => g.trim() && !isNoGroupTag(g)) ||
        Object.values(t.slotGroups ?? {}).some((v) => v.trim() && !isNoGroupTag(v))
    ).length;

    if (affectedCount === 0) {
      showToast('Nenhum professor possui agrupada ou grupo vinculado no momento.');
      return;
    }

    if (
      !window.confirm(
        `Deseja retirar TODOS os grupos e agrupadas de ${affectedCount} ${affectedCount === 1 ? 'professor' : 'professores'} em todo o sistema?\n\nOs horários disponíveis e as salas serão mantidos; apenas os vínculos de agrupadas e grupos serão removidos.`
      )
    ) {
      return;
    }

    try {
      const updatedCount = await clearAllTeacherGroups(teachers);
      setSelectedAgrupadas([]);
      setSelectedGrupos([]);
      setCellSiglaTeacherId(null);
      setEditingGroupTag(null);
      showToast(
        `Todos os grupos e agrupadas foram retirados de ${updatedCount} ${updatedCount === 1 ? 'professor' : 'professores'}.`
      );
    } catch (err) {
      console.error('Erro ao retirar todos os grupos e agrupadas:', err);
      showToast('Erro ao retirar grupos e agrupadas na Nuvem. Tente novamente.');
    }
  }

  async function handleClearCellAllGroups() {
    if (!selectedCellData) return;
    const targets = selectedCellData.availableTeachers.filter((t) =>
      Boolean(
        getSlotGroup(
          t,
          selectedCellData.segment,
          selectedCellData.day,
          selectedCellData.slot.id
        ).trim()
      )
    );
    if (targets.length === 0) {
      showToast('Nenhum professor desta célula possui grupo ou agrupada atribuído.');
      return;
    }

    try {
      let count = 0;
      for (const t of targets) {
        const hasDefault = (t.groups ?? []).some((g) => g.trim() && !isNoGroupTag(g));
        const before = cloneTeacherSnapshot(t);
        const updated = await setTeacherSlotGroup(
          t,
          selectedCellData.segment,
          selectedCellData.day,
          selectedCellData.slot.id,
          hasDefault ? NO_GROUP_SLOT_VALUE : ''
        );
        recordAdminChange(
          `Retirar grupo/agrupada de ${t.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`,
          before,
          updated
        );
        count += 1;
      }
      setCellSiglaTeacherId(null);
      showToast(
        `Grupos e agrupadas retirados de ${count} ${count === 1 ? 'professor' : 'professores'} em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
      );
    } catch (err) {
      console.error('Erro ao retirar grupos e agrupadas da célula:', err);
      showToast('Erro ao retirar grupos e agrupadas desta célula na Nuvem. Tente novamente.');
    }
  }

  async function handleSetCellTeacherGroupSigla(
    teacher: TeacherRecord,
    sigla: string
  ) {
    if (!selectedCellData) return;
    const clean = sigla.trim().replace(/\s+/g, ' ');
    const isClearing = clean === '' || clean === NO_GROUP_SLOT_VALUE || isNoGroupTag(clean);
    if (!isClearing) {
      const conflict = findAgrupadaGrupoTimeConflict(
        teachers,
        teacher,
        selectedCellData.segment,
        selectedCellData.day,
        selectedCellData.slot.id,
        { overrideRawGroup: clean }
      );
      if (conflict) {
        showToast(
          `Bloqueado: "${conflict.displayTag}" já está com ${conflict.otherTeacher.name} em ${getDayShort(selectedCellData.day)} ${conflict.otherSlot.label} (${SEGMENTS[conflict.otherSegment].shortName}).`
        );
        return;
      }
    }
    try {
      const before = cloneTeacherSnapshot(teacher);
      const updated = await setTeacherSlotGroup(
        teacher,
        selectedCellData.segment,
        selectedCellData.day,
        selectedCellData.slot.id,
        clean
      );
      recordAdminChange(
        !isClearing
          ? `Sigla "${clean}" em ${teacher.name}`
          : clean === NO_GROUP_SLOT_VALUE
            ? `Remover grupo desta aula de ${teacher.name}`
            : `Voltar grupo padrão de ${teacher.name}`,
        before,
        updated
      );
      showToast(
        !isClearing
          ? `Agrupada / Grupo "${clean}" vinculado a ${teacher.name} em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
          : clean === NO_GROUP_SLOT_VALUE
            ? `Agrupada / Grupo removido de ${teacher.name} apenas em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
            : `${teacher.name} voltou para o grupo padrão em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
      );
    } catch (err) {
      console.error('Erro ao salvar Agrupada / Grupo da aula:', err);
      showToast('Erro ao salvar Agrupada / Grupo na Nuvem. Tente novamente.');
    }
  }

  async function handleSetCellTeacherLocation(
    teacher: TeacherRecord,
    locationName: string
  ) {
    if (!selectedCellData) return;
    try {
      const before = cloneTeacherSnapshot(teacher);
      const updated = await setTeacherSlotLocation(
        teacher,
        selectedCellData.segment,
        selectedCellData.day,
        selectedCellData.slot.id,
        locationName
      );
      const clean = locationName.trim().replace(/\s+/g, ' ');
      const markedNoRoom =
        clean === NO_ROOM_SLOT_VALUE || (clean !== '' && isNoRoomLocation(clean));
      recordAdminChange(
        markedNoRoom
          ? `Marcar "${teacher.name}" sem sala (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`
          : clean
            ? `Sala "${clean}" para ${teacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`
            : `Voltar sala padrão para ${teacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`,
        before,
        updated
      );
      showToast(
        markedNoRoom
          ? `${teacher.name} marcado(a) como "Sem sala" em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} (não ocupa nenhum local — precisa definir uma sala).`
          : clean
            ? `${teacher.name} alocado(a) em "${clean}" em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
            : `${teacher.name} voltou para o local padrão em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
      );
    } catch (err) {
      console.error('Erro ao salvar local do horário:', err);
      showToast('Erro ao salvar sala na Nuvem. Verifique sua conexão.');
    }
  }

  async function handleSetSpecificSlotLocation(
    teacher: TeacherRecord,
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    locationName: string
  ) {
    const slotLabel =
      SEGMENTS[segment].slots.find((s) => s.id === slotId)?.label ?? slotId;
    try {
      const before = cloneTeacherSnapshot(teacher);
      const updated = await setTeacherSlotLocation(
        teacher,
        segment,
        day,
        slotId,
        locationName
      );
      const clean = locationName.trim().replace(/\s+/g, ' ');
      const markedNoRoom =
        clean === NO_ROOM_SLOT_VALUE || (clean !== '' && isNoRoomLocation(clean));
      recordAdminChange(
        markedNoRoom
          ? `Marcar "${teacher.name}" sem sala (${getDayShort(day)} ${slotLabel})`
          : clean
            ? `Sala "${clean}" para ${teacher.name} (${getDayShort(day)} ${slotLabel})`
            : `Voltar sala padrão para ${teacher.name} (${getDayShort(day)} ${slotLabel})`,
        before,
        updated
      );
      showToast(
        markedNoRoom
          ? `${teacher.name} marcado(a) como "Sem sala" em ${getDayShort(day)} ${slotLabel} (não ocupa local — precisa definir sala).`
          : clean
            ? `${teacher.name} alocado(a) em "${clean}" (${getDayShort(day)} ${slotLabel}).`
            : `${teacher.name} voltou para o local padrão (${getDayShort(day)} ${slotLabel}).`
      );
    } catch (err) {
      console.error('Erro ao salvar local específico:', err);
      showToast('Erro ao salvar sala na Nuvem. Verifique sua conexão.');
    }
  }

  async function handleAddTeacherSlotWithLocation(
    teacher: TeacherRecord,
    segment: SegmentKey,
    day: DayKey,
    slotId: string,
    locationName: string
  ) {
    const agConflict = findAgrupadaGrupoTimeConflict(
      teachers,
      teacher,
      segment,
      day,
      slotId
    );
    if (agConflict) {
      showToast(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(day)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }
    const slotLabel =
      SEGMENTS[segment].slots.find((s) => s.id === slotId)?.label ?? slotId;
    try {
      const before = cloneTeacherSnapshot(teacher);
      let updated = await addTeacherSlot(teacher, segment, day, slotId);
      const clean =
        locationName === '__default__'
          ? ''
          : locationName.trim().replace(/\s+/g, ' ');
      const markedNoRoom =
        clean === NO_ROOM_SLOT_VALUE || (clean !== '' && isNoRoomLocation(clean));
      if (clean) {
        updated = await setTeacherSlotLocation(
          updated,
          segment,
          day,
          slotId,
          clean
        );
      }
      recordAdminChange(
        markedNoRoom
          ? `Alocar ${teacher.name} como Sem local (${getDayShort(day)} ${slotLabel})`
          : clean
            ? `Alocar ${teacher.name} em "${clean}" (${getDayShort(day)} ${slotLabel})`
            : `Alocar ${teacher.name} (${getDayShort(day)} ${slotLabel})`,
        before,
        updated
      );
      showToast(
        markedNoRoom
          ? `${teacher.name} alocado(a) em ${getDayShort(day)} ${slotLabel} como "Sem local / Sem sala" (não ocupa nenhuma sala).`
          : clean
            ? `${teacher.name} alocado(a) em ${getDayShort(day)} ${slotLabel} na sala "${clean}".`
            : `${teacher.name} alocado(a) em ${getDayShort(day)} ${slotLabel}.`
      );
    } catch (err) {
      console.error('Erro ao alocar horário com sala:', err);
      showToast('Erro ao salvar horário e sala na Nuvem. Verifique sua conexão.');
    }
  }

  async function handleChangeTeacherLocations(
    teacher: TeacherRecord,
    nextTags: string[]
  ) {
    const before = cloneTeacherSnapshot(teacher);
    const updated = await updateTeacherLocations(teacher, nextTags);
    recordAdminChange(`Locais de aula de ${teacher.name}`, before, updated);
  }

  async function handleChangeTeacherGroups(
    teacher: TeacherRecord,
    nextGroups: string[]
  ) {
    const nextGroupString = nextGroups.join(', ');
    const nextSlotGroups: SlotGroupMap = { ...(teacher.slotGroups ?? {}) };
    let conflictClearedCount = 0;
    let firstConflictTeacher = '';
    if (nextGroupString.trim()) {
      for (const seg of SEGMENT_LIST) {
        for (const day of DAYS) {
          for (const slotId of teacher.availability[seg.key]?.[day.key] ?? []) {
            const slotKey = makeSlotGroupKey(seg.key, day.key, slotId);
            if (teacher.slotGroups?.[slotKey]?.trim()) continue;
            const agConflict = findAgrupadaGrupoTimeConflict(
              teachers,
              teacher,
              seg.key,
              day.key,
              slotId,
              { overrideRawGroup: nextGroupString }
            );
            if (agConflict) {
              nextSlotGroups[slotKey] = NO_GROUP_SLOT_VALUE;
              conflictClearedCount += 1;
              if (!firstConflictTeacher) {
                firstConflictTeacher = agConflict.otherTeacher.name;
              }
            }
          }
        }
      }
    }
    try {
      const before = cloneTeacherSnapshot(teacher);
      const updated = await updateTeacherGroups(
        teacher,
        nextGroups,
        conflictClearedCount > 0 ? nextSlotGroups : undefined
      );
      recordAdminChange(`Grupos de ${teacher.name}`, before, updated);
      if (updated.groups && updated.groups.length > 0) {
        showToast(
          conflictClearedCount > 0
            ? `Grupo(s) "${updated.groups.join(', ')}" atribuído(s) a ${teacher.name} (${conflictClearedCount} horário(s) ficaram sem grupo para evitar sobreposição com ${firstConflictTeacher}).`
            : `Grupo(s) de ${teacher.name}: ${updated.groups.join(', ')}.`
        );
      } else {
        showToast(`Grupos removidos de ${teacher.name}.`);
      }
    } catch (err) {
      console.error('Erro ao salvar grupos do professor:', err);
      showToast('Erro ao salvar Agrupada / Grupo do professor na Nuvem. Tente novamente.');
    }
  }

  const manageTeacher = useMemo(
    () => teachers.find((t) => t.id === manageTeacherId) ?? null,
    [teachers, manageTeacherId]
  );

  const draggedTeacher = useMemo(
    () => (matrixDrag ? teachers.find((t) => t.id === matrixDrag.teacherId) ?? null : null),
    [teachers, matrixDrag]
  );

  const selectedCellData = useMemo(() => {
    if (!selectedCellRef) return null;
    const seg = SEGMENTS[selectedCellRef.segment];
    const slot = seg.slots.find((s) => s.id === selectedCellRef.slotId);
    if (!slot) return null;

    const slotTeachersAll = teachers.filter(
      (t) =>
        t.segments.includes(selectedCellRef.segment) &&
        (t.availability[selectedCellRef.segment]?.[selectedCellRef.day] ?? []).includes(
          selectedCellRef.slotId
        )
    );

    const q = selectedCellRef.useFilters ? searchQuery.trim().toLowerCase() : '';
    const cellTeachers = slotTeachersAll.filter((t) => {
      if (
        selectedCellRef.locationKeysFilter &&
        selectedCellRef.locationKeysFilter.length > 0
      ) {
        if (
          !selectedCellRef.locationKeysFilter.some((lk) =>
            teacherSlotMatchesLocation(
              t,
              lk,
              selectedCellRef.segment,
              selectedCellRef.day,
              selectedCellRef.slotId
            )
          )
        ) {
          return false;
        }
      } else if (
        selectedCellRef.locationKeyFilter &&
        !teacherSlotMatchesLocation(
          t,
          selectedCellRef.locationKeyFilter,
          selectedCellRef.segment,
          selectedCellRef.day,
          selectedCellRef.slotId
        )
      ) {
        return false;
      }
      if (selectedCellRef.useFilters) {
        if (
          !slotMatchesAgrupadaGrupoFilter(
            t,
            selectedCellRef.segment,
            selectedCellRef.day,
            selectedCellRef.slotId,
            selectedAgrupadas,
            selectedGrupos
          )
        ) {
          return false;
        }
        if (
          !showWithoutGroup &&
          !getSlotGroup(
            t,
            selectedCellRef.segment,
            selectedCellRef.day,
            selectedCellRef.slotId
          ).trim()
        ) {
          return false;
        }
        if (
          !showWithoutRoom &&
          getEffectiveSlotLocations(
            t,
            selectedCellRef.segment,
            selectedCellRef.day,
            selectedCellRef.slotId
          ).length === 0
        ) {
          return false;
        }
        if (q) {
          const allLocs = getAllTeacherLocations(t);
          const matchesQuery =
            t.name.toLowerCase().includes(q) ||
            t.subjects.toLowerCase().includes(q) ||
            allLocs.some((l) => l.toLowerCase().includes(q)) ||
            (t.groups ?? []).some((g) => g.toLowerCase().includes(q));
          if (!matchesQuery) return false;
        }
      }
      return true;
    });

    const focusedTeacher = selectedCellRef.focusTeacherId
      ? slotTeachersAll.find((t) => t.id === selectedCellRef.focusTeacherId)
      : undefined;

    const displayedTeachers = selectedCellRef.focusTeacherId
      ? focusedTeacher
        ? [focusedTeacher]
        : []
      : cellTeachers;

    return {
      segment: selectedCellRef.segment,
      day: selectedCellRef.day,
      slot,
      cellTeachers,
      availableTeachers: displayedTeachers,
      isFocusedSingleTeacher: Boolean(selectedCellRef.focusTeacherId),
      locationKeyFilter: selectedCellRef.locationKeyFilter,
      locationKeysFilter: selectedCellRef.locationKeysFilter,
      preferredLocation: selectedCellRef.preferredLocation,
    };
  }, [
    selectedCellRef,
    teachers,
    searchQuery,
    selectedAgrupadas,
    selectedGrupos,
    showWithoutGroup,
    showWithoutRoom,
  ]);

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

  const stats = useMemo(() => {
    let infantil = 0;
    let fund1 = 0;
    let fund2 = 0;
    let withOverlaps = 0;
    let teacherOverlapPairs = 0;
    let totalSlotsAll = 0;
    let noRoomSlotsCount = 0;

    for (const t of teachers) {
      if (t.segments.includes('infantil')) infantil++;
      if (t.segments.includes('fund1')) fund1++;
      if (t.segments.includes('fund2')) fund2++;
      const tOv = teacherOverlapsMap.get(t.id) ?? [];
      if (tOv.length > 0) {
        withOverlaps++;
        teacherOverlapPairs += tOv.length;
      }
      totalSlotsAll += countTotalSlots(t.availability, t.segments);
      for (const seg of SEGMENT_LIST) {
        if (!t.segments.includes(seg.key)) continue;
        for (const d of DAYS) {
          for (const slotId of t.availability[seg.key]?.[d.key] ?? []) {
            if (getEffectiveSlotLocations(t, seg.key, d.key, slotId).length === 0) {
              noRoomSlotsCount++;
            }
          }
        }
      }
    }

    return {
      total: teachers.length,
      infantil,
      fund1,
      fund2,
      withOverlaps,
      teacherOverlapPairs,
      roomConflictsCount: allRoomConflicts.length,
      totalSlotsAll,
      noRoomSlotsCount,
    };
  }, [teachers, teacherOverlapsMap, allRoomConflicts.length]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (segmentFilter !== 'all' && !teacherActsInSegment(t, segmentFilter)) {
        return false;
      }
      const allLocs = getAllTeacherLocations(t);
      if (locationFilter !== 'all') {
        const locs = allLocs.map((l) => l.toLowerCase());
        if (locationFilter === '__none__') {
          const hasAnySlotNoRoom = SEGMENT_LIST.some(
            (seg) =>
              t.segments.includes(seg.key) &&
              DAYS.some((d) =>
                (t.availability[seg.key]?.[d.key] ?? []).some(
                  (slotId) =>
                    getEffectiveSlotLocations(t, seg.key, d.key, slotId)
                      .length === 0
                )
              )
          );
          if (allLocs.length > 0 && !hasAnySlotNoRoom) return false;
        } else if (!locs.includes(locationFilter.toLowerCase())) {
          return false;
        }
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subjects.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q) ||
        allLocs.some((l) => l.toLowerCase().includes(q)) ||
        (t.groups ?? []).some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [teachers, searchQuery, segmentFilter, locationFilter]);

  const matrixTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (!t.segments.includes(matrixSegment)) return false;
      const allLocs = getAllTeacherLocations(t);
      if (locationFilter !== 'all') {
        const locs = allLocs.map((l) => l.toLowerCase());
        if (locationFilter === '__none__') {
          const hasSlotNoRoomInMatrix = DAYS.some((d) =>
            (t.availability[matrixSegment]?.[d.key] ?? []).some(
              (slotId) =>
                getEffectiveSlotLocations(t, matrixSegment, d.key, slotId)
                  .length === 0
            )
          );
          if (allLocs.length > 0 && !hasSlotNoRoomInMatrix) return false;
        } else if (!locs.includes(locationFilter.toLowerCase())) {
          return false;
        }
      }
      if (
        (selectedAgrupadas.length > 0 || selectedGrupos.length > 0) &&
        !teacherMatchesAgrupadaGrupoFilter(t, selectedAgrupadas, selectedGrupos)
      ) {
        return false;
      }
      if (!showWithoutGroup) {
        const activeMatrixSlots = DAYS.flatMap((d) =>
          (t.availability[matrixSegment]?.[d.key] ?? []).map((slotId) => ({
            day: d.key,
            slotId,
          }))
        );
        const hasGroupedSlot =
          activeMatrixSlots.length > 0
            ? activeMatrixSlots.some(
                (s) => getSlotGroup(t, matrixSegment, s.day, s.slotId).trim().length > 0
              )
            : (t.groups ?? []).some((g) => g.trim().length > 0);
        if (!hasGroupedSlot) return false;
      }
      if (!showWithoutRoom) {
        const activeMatrixSlots = DAYS.flatMap((d) =>
          (t.availability[matrixSegment]?.[d.key] ?? []).map((slotId) => ({
            day: d.key,
            slotId,
          }))
        );
        const hasRoomedSlot =
          activeMatrixSlots.length > 0
            ? activeMatrixSlots.some(
                (s) => getEffectiveSlotLocations(t, matrixSegment, s.day, s.slotId).length > 0
              )
            : allLocs.length > 0;
        if (!hasRoomedSlot) return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subjects.toLowerCase().includes(q) ||
        allLocs.some((l) => l.toLowerCase().includes(q)) ||
        (t.groups ?? []).some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [
    teachers,
    matrixSegment,
    searchQuery,
    locationFilter,
    selectedAgrupadas,
    selectedGrupos,
    showWithoutGroup,
    showWithoutRoom,
  ]);

  function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (passwordInput === getAdminPassword()) {
      onLogin();
      setLoginError(null);
      setPasswordInput('');
    } else {
      setLoginError('Senha incorreta. Tente novamente.');
    }
  }

  async function handleDelete(teacher: TeacherRecord) {
    const confirmed = window.confirm(
      `Deseja realmente excluir o cadastro de "${teacher.name}"? Esta ação não pode ser desfeita.`
    );
    if (!confirmed) return;
    await deleteTeacher(teacher.id);
    if (manageTeacherId === teacher.id) setManageTeacherId(null);
    showToast(`Cadastro de ${teacher.name} excluído.`);
  }

  async function handleResetTeacher(teacher: TeacherRecord) {
    const confirmed = window.confirm(
      `Restaurar a disponibilidade de "${teacher.name}" para a versão original enviada pelo professor?`
    );
    if (!confirmed) return;
    const before = cloneTeacherSnapshot(teacher);
    const updated = await resetTeacherToOriginal(teacher);
    recordAdminChange(`Resetar grade de ${teacher.name}`, before, updated);
    showToast(`Grade de ${teacher.name} restaurada para a versão do professor!`);
  }

  async function handleMatrixDrop(toDay: DayKey, toSlotId: string) {
    if (!matrixDrag || !draggedTeacher) {
      setMatrixDrag(null);
      setMatrixDragOverKey(null);
      return;
    }

    const { segment, fromDay, fromSlotId } = matrixDrag;
    setMatrixDrag(null);
    setMatrixDragOverKey(null);

    if (fromDay === toDay && fromSlotId === toSlotId) return;

    const moveConflict = findTeacherMoveConflict(
      draggedTeacher.availability,
      segment,
      fromDay,
      fromSlotId,
      segment,
      toDay,
      toSlotId
    );
    if (moveConflict) {
      showToast(
        `${draggedTeacher.name} já possui outra aula vinculada em ${SEGMENTS[moveConflict.segment].shortName} (${moveConflict.slot.label}) neste horário.`
      );
      return;
    }

    const agConflict = findAgrupadaGrupoTimeConflict(
      teachers,
      draggedTeacher,
      segment,
      toDay,
      toSlotId,
      { fromSegment: segment, fromDay, fromSlotId }
    );
    if (agConflict) {
      showToast(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(toDay)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }

    const origAv = getOriginalAvailability(draggedTeacher);
    const isOffered = (origAv[segment]?.[toDay] ?? []).includes(toSlotId);

    if (restrictDragToOriginal && !isOffered) {
      showToast(
        `${draggedTeacher.name} não ofereceu esse horário originalmente. Desmarque a trava acima da grade se desejar mover livremente.`
      );
      return;
    }

    const toSlot = SEGMENTS[segment].slots.find((s) => s.id === toSlotId);
    const fromSlot = SEGMENTS[segment].slots.find((s) => s.id === fromSlotId);

    const before = cloneTeacherSnapshot(draggedTeacher);
    const updated = await moveTeacherSlot(
      draggedTeacher,
      segment,
      fromDay,
      fromSlotId,
      toDay,
      toSlotId
    );
    recordAdminChange(
      `Mover ${draggedTeacher.name} (${getDayShort(fromDay)} ${fromSlot?.label ?? ''} → ${getDayShort(toDay)} ${toSlot?.label ?? ''})`,
      before,
      updated
    );
    showToast(
      `Horário de ${draggedTeacher.name} movido de ${getDayShort(fromDay)} ${fromSlot?.label ?? ''} para ${getDayShort(toDay)} ${toSlot?.label ?? ''}.`
    );
  }

  async function handleMoveTeacherSlotFromView(
    teacher: TeacherRecord,
    fromSegment: SegmentKey,
    fromDay: DayKey,
    fromSlotId: string,
    toSegment: SegmentKey,
    toDay: DayKey,
    toSlotId: string
  ) {
    if (
      fromSegment === toSegment &&
      fromDay === toDay &&
      fromSlotId === toSlotId
    ) {
      return;
    }

    const moveConflict = findTeacherMoveConflict(
      teacher.availability,
      fromSegment,
      fromDay,
      fromSlotId,
      toSegment,
      toDay,
      toSlotId
    );
    if (moveConflict) {
      showToast(
        `${teacher.name} já possui outra aula vinculada em ${SEGMENTS[moveConflict.segment].shortName} (${moveConflict.slot.label}) neste horário.`
      );
      return;
    }

    const agConflict = findAgrupadaGrupoTimeConflict(
      teachers,
      teacher,
      toSegment,
      toDay,
      toSlotId,
      { fromSegment, fromDay, fromSlotId }
    );
    if (agConflict) {
      showToast(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(toDay)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }

    const origAv = getOriginalAvailability(teacher);
    const isOffered = (origAv[toSegment]?.[toDay] ?? []).includes(toSlotId);

    if (restrictDragToOriginal && !isOffered) {
      showToast(
        `${teacher.name} não ofereceu esse horário originalmente. Desmarque "Restringir arrastar à oferta" para mover livremente.`
      );
      return;
    }

    const fromSlot = SEGMENTS[fromSegment].slots.find((s) => s.id === fromSlotId);
    const toSlot = SEGMENTS[toSegment].slots.find((s) => s.id === toSlotId);
    const before = cloneTeacherSnapshot(teacher);
    const updated = await moveTeacherSlot(
      teacher,
      fromSegment,
      fromDay,
      fromSlotId,
      toDay,
      toSlotId,
      toSegment
    );

    const segTransition =
      fromSegment === toSegment
        ? ''
        : ` (${SEGMENTS[fromSegment].shortName} → ${SEGMENTS[toSegment].shortName})`;

    recordAdminChange(
      `Mover ${teacher.name} (${getDayShort(fromDay)} ${fromSlot?.label ?? ''} → ${getDayShort(toDay)} ${toSlot?.label ?? ''}${segTransition})`,
      before,
      updated
    );
    showToast(
      `Horário de ${teacher.name} movido de ${getDayShort(fromDay)} ${fromSlot?.label ?? ''} para ${getDayShort(toDay)} ${toSlot?.label ?? ''}${segTransition}.`
    );
  }

  async function handleCellRemoveTeacher(teacher: TeacherRecord) {
    if (!selectedCellData) return;
    const before = cloneTeacherSnapshot(teacher);
    const updated = await removeTeacherSlot(
      teacher,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id
    );
    recordAdminChange(
      `Remover ${teacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`,
      before,
      updated
    );
    showToast(
      `${teacher.name} removido(a) da grade em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} (mantido na oferta original).`
    );
  }

  async function handleCellPermanentDeleteTeacher(teacher: TeacherRecord) {
    if (!selectedCellData) return;
    const confirmed = window.confirm(
      `Excluir DEFINITIVAMENTE o horário ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} (${SEGMENTS[selectedCellData.segment].shortName}) de "${teacher.name}"?\n\nEste horário será apagado da grade e da disponibilidade original enviada pelo professor (não voltará ao resetar).`
    );
    if (!confirmed) return;

    const before = cloneTeacherSnapshot(teacher);
    const updated = await permanentlyDeleteTeacherSlot(
      teacher,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id
    );
    recordAdminChange(
      `Excluir definitivamente ${teacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`,
      before,
      updated
    );
    if (cellMoveTeacherId === teacher.id) {
      setCellMoveTeacherId(null);
      setCellMoveTarget('');
    }
    showToast(
      `Horário ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} excluído definitivamente de ${teacher.name}.`
    );
  }

  async function handleCellMoveConfirm(teacher: TeacherRecord) {
    if (!selectedCellData || !cellMoveTarget) return;
    const [toDay, toSlotId] = cellMoveTarget.split('|') as [DayKey, string];
    if (!toDay || !toSlotId) return;

    const moveConflict = findTeacherMoveConflict(
      teacher.availability,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id,
      selectedCellData.segment,
      toDay,
      toSlotId
    );
    if (moveConflict) {
      showToast(
        `${teacher.name} já possui outra aula vinculada em ${SEGMENTS[moveConflict.segment].shortName} (${moveConflict.slot.label}) neste horário.`
      );
      return;
    }

    const agConflict = findAgrupadaGrupoTimeConflict(
      teachers,
      teacher,
      selectedCellData.segment,
      toDay,
      toSlotId,
      {
        fromSegment: selectedCellData.segment,
        fromDay: selectedCellData.day,
        fromSlotId: selectedCellData.slot.id,
      }
    );
    if (agConflict) {
      showToast(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(toDay)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }

    const toSlot = SEGMENTS[selectedCellData.segment].slots.find(
      (s) => s.id === toSlotId
    );

    const before = cloneTeacherSnapshot(teacher);
    const updated = await moveTeacherSlot(
      teacher,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id,
      toDay,
      toSlotId
    );
    recordAdminChange(
      `Mover ${teacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} → ${getDayShort(toDay)} ${toSlot?.label ?? ''})`,
      before,
      updated
    );
    setCellMoveTeacherId(null);
    setCellMoveTarget('');
    showToast(
      `Horário de ${teacher.name} movido para ${getDayShort(toDay)} ${toSlot?.label ?? ''}.`
    );
  }

  async function handleCellAddTeacher() {
    if (!selectedCellData || !cellAddTeacherId) return;
    const targetTeacher = teachers.find((t) => t.id === cellAddTeacherId);
    if (!targetTeacher) return;

    const agConflict = findAgrupadaGrupoTimeConflict(
      teachers,
      targetTeacher,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id
    );
    if (agConflict) {
      showToast(
        `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(selectedCellData.day)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName}).`
      );
      return;
    }

    const before = cloneTeacherSnapshot(targetTeacher);
    let updated = await addTeacherSlot(
      targetTeacher,
      selectedCellData.segment,
      selectedCellData.day,
      selectedCellData.slot.id
    );
    const chosenRoom = cellAddLocation.trim().replace(/\s+/g, ' ');
    const markedNoRoom =
      chosenRoom === NO_ROOM_SLOT_VALUE ||
      (chosenRoom !== '' && isNoRoomLocation(chosenRoom));
    if (chosenRoom) {
      updated = await setTeacherSlotLocation(
        updated,
        selectedCellData.segment,
        selectedCellData.day,
        selectedCellData.slot.id,
        chosenRoom
      );
    }
    recordAdminChange(
      markedNoRoom
        ? `Adicionar ${targetTeacher.name} como Sem local (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`
        : chosenRoom
          ? `Adicionar ${targetTeacher.name} em "${chosenRoom}" (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`
          : `Adicionar ${targetTeacher.name} (${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label})`,
      before,
      updated
    );
    setCellAddTeacherId('');
    setCellAddLocation(selectedCellRef?.preferredLocation ?? '');
    showToast(
      markedNoRoom
        ? `${targetTeacher.name} adicionado(a) em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} como "Sem local / Sem sala" (não ocupa nenhuma sala).`
        : chosenRoom
          ? `${targetTeacher.name} adicionado(a) em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label} na sala "${chosenRoom}".`
          : `${targetTeacher.name} adicionado(a) em ${getDayShort(selectedCellData.day)} ${selectedCellData.slot.label}.`
    );
  }

  async function handleLoadDemo() {
    await seedDemoTeachers();
    showToast('3 professores de demonstração carregados com sucesso!');
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list: TeacherRecord[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.teachers)
          ? parsed.teachers
          : [];
      if (list.length === 0) {
        showToast('Arquivo JSON sem registros válidos de professores.');
        return;
      }
      const imported = await importTeachersBatch(list);
      showToast(`${imported} cadastro(s) importado(s) com sucesso!`);
    } catch {
      showToast('Erro ao ler o arquivo JSON. Verifique o formato.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function processExcelFiles(rawFiles: File[]) {
    if (rawFiles.length === 0) return;

    const { valid, ignoredCount } = filterSpreadsheetFiles(rawFiles);
    if (valid.length === 0) {
      showToast(
        'Nenhuma planilha válida (.xlsx, .xls ou .csv) foi encontrada na seleção.'
      );
      return;
    }

    setExcelModalOpen(true);
    setReadingExcelFiles(true);
    try {
      const { batches: newBatches } = await parseMultipleExcelFiles(valid);
      setExcelPreview((prev) => {
        const existing = prev?.batches ?? [];
        const newNames = new Set(newBatches.map((b) => b.fileName));
        const allBatches = [
          ...existing.filter((b) => !newNames.has(b.fileName)),
          ...newBatches,
        ];
        return {
          batches: allBatches,
          merged: mergeParsedExcelBatches(allBatches),
        };
      });
      if (!excelPreview) {
        setExcelImportMode('merge');
      }
      if (ignoredCount > 0) {
        showToast(
          `${valid.length} ${valid.length === 1 ? 'planilha carregada' : 'planilhas carregadas'} (${ignoredCount} ${ignoredCount === 1 ? 'arquivo não-planilha ignorado' : 'arquivos não-planilha ignorados'}).`
        );
      }
    } catch (err) {
      console.error(err);
      showToast(
        'Não foi possível ler as planilhas. Verifique se são arquivos .xlsx, .xls ou .csv válidos.'
      );
    } finally {
      setReadingExcelFiles(false);
    }
  }

  async function handleSelectExcelFile(e: React.ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(e.target.files ?? []);
    try {
      await processExcelFiles(selectedFiles);
    } finally {
      e.target.value = '';
    }
  }

  async function handleExcelDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setExcelDropActive(false);
    if (importingExcel || readingExcelFiles) return;
    const files = await extractFilesFromDataTransfer(e.dataTransfer);
    await processExcelFiles(files);
  }

  function handleRemovePreviewFile(index: number) {
    setExcelPreview((prev) => {
      if (!prev) return null;
      const nextBatches = prev.batches.filter((_, i) => i !== index);
      if (nextBatches.length === 0) return null;
      return {
        batches: nextBatches,
        merged: mergeParsedExcelBatches(nextBatches),
      };
    });
  }

  function handleClearPreviewQueue() {
    setExcelPreview(null);
  }

  function handleCloseExcelModal() {
    if (importingExcel || readingExcelFiles) return;
    setExcelModalOpen(false);
    setExcelPreview(null);
    setExcelDropActive(false);
  }

  async function handleConfirmExcelImport() {
    if (!excelPreview || excelPreview.merged.teachers.length === 0) return;
    setImportingExcel(true);
    try {
      const toSave = mergeImportedIntoExisting(
        excelPreview.merged.teachers,
        teachers,
        excelImportMode
      );
      for (const item of toSave) {
        await saveTeacher(item, { source: 'teacher' });
      }
      const totalTeachers = toSave.length;
      const totalFiles = excelPreview.batches.length;
      setExcelPreview(null);
      setExcelModalOpen(false);
      showToast(
        `${totalFiles} ${totalFiles === 1 ? 'planilha importada' : 'planilhas importadas'} com sucesso! ${totalTeachers} ${totalTeachers === 1 ? 'professor importado' : 'professores importados'}.`
      );
    } catch (err) {
      console.error(err);
      showToast('Erro ao salvar os dados importados das planilhas.');
    } finally {
      setImportingExcel(false);
    }
  }

  function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.trim().length < 4) {
      showToast('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    setCustomAdminPassword(newPassword.trim());
    setNewPassword('');
    showToast('Senha da coordenação atualizada neste navegador!');
  }

  function showToast(msg: string) {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  // Tela de login da Coordenação
  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-md py-8 sm:py-14">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-center text-xl font-bold text-slate-900">
            Login da Coordenação
          </h1>
          <p className="mt-1 text-center text-sm text-slate-500">
            Área restrita para visualizar a grade consolidada, gerenciar professores e
            exportar planilhas.
          </p>

          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Senha de acesso
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="admin-password"
                  type="password"
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="Digite a senha da coordenação"
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
            </div>

            {loginError && (
              <p className="text-xs font-medium text-rose-600">{loginError}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-xs"
            >
              Entrar na Coordenação
            </button>
          </form>
        </div>
      </div>
    );
  }

  const currentMatrixSegment = SEGMENTS[matrixSegment];

  const historyControls = (
    <div className="inline-flex items-center rounded-xl border border-slate-300 bg-white p-0.5 shadow-2xs shrink-0">
      <button
        type="button"
        onClick={handleUndo}
        disabled={undoStack.length === 0 || applyingHistory}
        title={
          undoStack.length > 0
            ? `Voltar: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
            : 'Voltar última mudança (Ctrl+Z)'
        }
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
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
        onClick={handleRedo}
        disabled={redoStack.length === 0 || applyingHistory}
        title={
          redoStack.length > 0
            ? `Refazer: ${redoStack[redoStack.length - 1].label} (Ctrl+Y)`
            : 'Refazer mudança desfeita (Ctrl+Y)'
        }
        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
          redoStack.length > 0
            ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            : 'text-slate-700 hover:bg-slate-100'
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
  );

  return (
    <div className="space-y-6">
      {/* Cabeçalho do Painel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            Painel da Coordenação
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Acompanhe as disponibilidades em tempo real e monte a grade da escola.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={excelInputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            onChange={handleSelectExcelFile}
            className="hidden"
          />
          <input
            ref={excelFolderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            onChange={handleSelectExcelFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => setExcelModalOpen(true)}
            title="Importe um grupo de planilhas (.xlsx, .xls, .csv) ou uma pasta inteira de uma vez"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-xs"
          >
            <Upload className="h-4 w-4" />
            Importar Planilhas
          </button>
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              disabled={teachers.length === 0}
              aria-expanded={exportMenuOpen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer shadow-xs"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Exportar Excel (.xlsx)</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  exportMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl z-40 space-y-1">
                <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Escolha o formato da planilha Excel
                </div>

                <button
                  type="button"
                  onClick={() => {
                    exportExcelByGrid(teachers);
                    setExportMenuOpen(false);
                    showToast('Excel por Grade (todos os segmentos) exportado!');
                  }}
                  className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-emerald-50 transition cursor-pointer"
                >
                  <CalendarDays className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Por Grade (Consolidada)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Uma aba por segmento (Infantil, Fund. I, Fund. II)
                    </div>
                  </div>
                </button>

                {activeTab === 'consolidated' && (
                  <button
                    type="button"
                    onClick={() => {
                      exportExcelByGrid(teachers, { segmentKey: matrixSegment });
                      setExportMenuOpen(false);
                      showToast(
                        `Excel apenas da grade ${currentMatrixSegment.shortName} exportado!`
                      );
                    }}
                    className="w-full flex items-center gap-2 rounded-lg pl-9 pr-3 py-1.5 text-left text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                  >
                    ↳ Apenas grade atual ({currentMatrixSegment.shortName})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    exportExcelByTeacher(teachers);
                    setExportMenuOpen(false);
                    showToast('Excel por Professor (1 aba por professor) exportado!');
                  }}
                  className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-emerald-50 transition cursor-pointer"
                >
                  <User className="h-4 w-4 text-indigo-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Por Professor
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Uma aba por professor com sua grade semanal
                    </div>
                  </div>
                </button>

                {activeTab === 'by_teacher' && selectedViewTeacherId && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = teachers.find((x) => x.id === selectedViewTeacherId);
                      exportExcelByTeacher(teachers, {
                        teacherId: selectedViewTeacherId,
                      });
                      setExportMenuOpen(false);
                      showToast(
                        `Excel de ${t?.name ?? 'professor selecionado'} exportado!`
                      );
                    }}
                    className="w-full flex items-center gap-2 rounded-lg pl-9 pr-3 py-1.5 text-left text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                  >
                    ↳ Apenas professor selecionado
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    exportExcelByLocation(teachers, allAvailableLocationTags);
                    setExportMenuOpen(false);
                    showToast('Excel por Local de Aula exportado!');
                  }}
                  className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-emerald-50 transition cursor-pointer"
                >
                  <MapPin className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Por Local de Aula
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Uma aba por sala/espaço com professores e conflitos
                    </div>
                  </div>
                </button>

                {locationFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      exportExcelByLocation(teachers, allAvailableLocationTags, {
                        locationTag: locationFilter,
                      });
                      setExportMenuOpen(false);
                      showToast(`Excel do local "${locationFilter}" exportado!`);
                    }}
                    className="w-full flex items-center gap-2 rounded-lg pl-9 pr-3 py-1.5 text-left text-[11px] font-semibold text-amber-800 hover:bg-amber-50 transition cursor-pointer"
                  >
                    ↳ Apenas local filtrado ({locationFilter === '__none__' ? 'Sem local' : locationFilter})
                  </button>
                )}

                <div className="border-t border-slate-100 my-1" />

                <button
                  type="button"
                  onClick={() => {
                    exportToExcel(teachers);
                    setExportMenuOpen(false);
                    showToast('Excel completo (Resumo + Grades + Base) exportado!');
                  }}
                  className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-50 transition cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4 text-slate-600 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">
                      Relatório Completo (Tudo em 1)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Resumo + Grades + Base Detalhada
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => exportToCsv(teachers)}
            disabled={teachers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Notificação flutuante (sempre visível mesmo com pop-up aberto ou página rolada) */}
      {statusMessage && (() => {
        const isWarnOrErr =
          statusMessage.startsWith('Bloqueado:') ||
          statusMessage.startsWith('Erro') ||
          statusMessage.startsWith('A nova senha');
        return (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-[70] max-w-md rounded-xl border px-4 py-3 text-sm font-medium shadow-xl flex flex-wrap items-center justify-between gap-2 no-print ${
              isWarnOrErr
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span className="flex items-center gap-2">
              {isWarnOrErr ? (
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              )}
              <span>{statusMessage}</span>
            </span>
            <div className="flex items-center gap-2">
              {undoStack.length > 0 && !statusMessage.startsWith('Desfeito:') && !isWarnOrErr && (
                <button
                  type="button"
                  disabled={applyingHistory}
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Voltar
                </button>
              )}
              {redoStack.length > 0 && statusMessage.startsWith('Desfeito:') && (
                <button
                  type="button"
                  disabled={applyingHistory}
                  onClick={handleRedo}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                  Refazer
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className={isWarnOrErr ? 'text-amber-700 hover:text-amber-950 cursor-pointer' : 'text-emerald-700 hover:text-emerald-900 cursor-pointer'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Professores</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {stats.totalSlotsAll} horários ofertados
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4">
          <div className="text-xs font-semibold text-rose-700">Infantil</div>
          <div className="mt-1 text-2xl font-bold text-rose-900">{stats.infantil}</div>
          <div className="text-[11px] text-rose-700/70 mt-0.5">professores</div>
        </div>
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
          <div className="text-xs font-semibold text-emerald-700">Fundamental I</div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{stats.fund1}</div>
          <div className="text-[11px] text-emerald-700/70 mt-0.5">professores</div>
        </div>
        <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4">
          <div className="text-xs font-semibold text-indigo-700">Fundamental II</div>
          <div className="mt-1 text-2xl font-bold text-indigo-900">{stats.fund2}</div>
          <div className="text-[11px] text-indigo-700/70 mt-0.5">professores</div>
        </div>
        <div
          className={`rounded-2xl border p-4 col-span-2 lg:col-span-1 ${
            stats.roomConflictsCount > 0
              ? 'border-rose-200/90 bg-rose-50/60'
              : 'border-amber-200/80 bg-amber-50/50'
          }`}
        >
          <div
            className={`text-xs font-semibold flex items-center gap-1 ${
              stats.roomConflictsCount > 0 ? 'text-rose-800' : 'text-amber-800'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Conflitos & Sobreposições
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className="text-2xl font-bold text-amber-900"
              title="Sobreposições de professor no mesmo horário"
            >
              {stats.teacherOverlapPairs}
            </span>
            <span className="text-xs font-semibold text-slate-400">/</span>
            <span
              className="text-2xl font-bold text-rose-700"
              title="Conflitos de mesma sala por professores diferentes"
            >
              {stats.roomConflictsCount}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 leading-tight">
            <span className="font-semibold text-amber-800">prof. mesmo horário</span>
            {' • '}
            <span className="font-semibold text-rose-700">mesma sala</span>
          </div>
        </div>
      </div>

      {isFirebaseConfigured && unsyncedLocalSummary.unsyncedTeachers.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 text-xs text-indigo-950">
            <Cloud className="h-4 w-4 text-indigo-600 shrink-0" />
            <span>
              <strong>
                {unsyncedLocalSummary.unsyncedTeachers.length}{' '}
                {unsyncedLocalSummary.unsyncedTeachers.length === 1
                  ? 'professor salvo'
                  : 'professores salvos'}
              </strong>{' '}
              apenas neste navegador ainda não estão na Nuvem (necessário para aparecer em outros navegadores/emails).
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSyncLocalBackupToCloud()}
            disabled={syncingLocalToCloud}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer shadow-xs"
          >
            <Cloud className="h-3.5 w-3.5" />
            {syncingLocalToCloud ? 'Enviando...' : 'Enviar para a Nuvem agora'}
          </button>
        </div>
      )}

      {/* Faixa de alerta rápida quando houver sobreposição de professor, conflito de sala ou aulas sem sala */}
      {teachers.length > 0 &&
        (stats.teacherOverlapPairs > 0 ||
          stats.roomConflictsCount > 0 ||
          stats.noRoomSlotsCount > 0) && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5 no-print">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {stats.teacherOverlapPairs > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstOverlapTeacher = teachers.find(
                      (t) => (teacherOverlapsMap.get(t.id)?.length ?? 0) > 0
                    );
                    if (firstOverlapTeacher) {
                      setSelectedViewTeacherId(firstOverlapTeacher.id);
                    }
                    setActiveTab('by_teacher');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100 transition cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>
                    <strong>{stats.teacherOverlapPairs}</strong>{' '}
                    {stats.teacherOverlapPairs === 1
                      ? 'sobreposição de professor no mesmo horário'
                      : 'sobreposições de professor no mesmo horário'}
                  </span>
                </button>
              )}

              {stats.roomConflictsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('by_location')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-950 hover:bg-rose-100 transition cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  <span>
                    <strong>{stats.roomConflictsCount}</strong>{' '}
                    {stats.roomConflictsCount === 1
                      ? 'conflito de mesma sala por professores diferentes'
                      : 'conflitos de mesma sala por professores diferentes'}
                  </span>
                </button>
              )}

              {stats.noRoomSlotsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('consolidated');
                    setLocationFilter('__none__');
                  }}
                  title="Professores com disponibilidade marcada, mas sem sala vinculada (não ocupam nenhum local)"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-amber-400 bg-amber-50/90 px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100 transition cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>
                    <strong>{stats.noRoomSlotsCount}</strong>{' '}
                    {stats.noRoomSlotsCount === 1
                      ? 'aula disponível sem sala (precisa definir)'
                      : 'aulas disponíveis sem sala (precisam definir)'}
                  </span>
                </button>
              )}
            </div>
            <span className="text-[11px] text-slate-500">
              Células em <strong className="text-rose-700">vermelho</strong> = conflito de sala •{' '}
              <strong className="text-amber-700">âmbar / tracejado</strong> = sobreposição ou sem sala
            </span>
          </div>
        )}

      {/* Estado vazio com opção de importar Excel ou carregar exemplos */}
      {teachers.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-base font-bold text-slate-800">
            Nenhuma disponibilidade cadastrada ainda
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-lg mx-auto">
            Assim que os professores preencherem o formulário no Portal do Professor, as
            grades aparecerão automaticamente aqui. Você também pode importar uma planilha
            Excel pronta ou carregar exemplos para testar:
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setExcelModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              Importar Grupo de Planilhas
            </button>
            <button
              type="button"
              onClick={() => excelFolderInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
            >
              <FolderUp className="h-4 w-4" />
              Importar Pasta Inteira
            </button>
            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Baixar modelo de planilha
            </button>
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Carregar 3 exemplos
            </button>
          </div>
        </div>
      )}

      {/* Navegação interna do Painel */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 no-print">
        <button
          type="button"
          onClick={() => setActiveTab('consolidated')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'consolidated'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <CalendarDays className="h-4 w-4" />
          Grade Consolidada
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('by_teacher')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'by_teacher'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <User className="h-4 w-4" />
          Por Professor
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('by_location')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'by_location'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <MapPin className="h-4 w-4" />
          Por Local
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('free_locations')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'free_locations'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <DoorOpen className="h-4 w-4" />
          Locais Livres
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('patio_agrupadas')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'patio_agrupadas'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Pátio / Agrupadas
          {patioEntries.length > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                activeTab === 'patio_agrupadas'
                  ? 'bg-white/25 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {patioEntries.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('teachers')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'teachers'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="h-4 w-4" />
          Professores ({teachers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('exports')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
            activeTab === 'exports'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Settings className="h-4 w-4" />
          Exportação, Nuvem & Senha
        </button>

        {/* Controles rápidos das grades: Exibir Professor/Matéria + Siglas de Grupos */}
        {(activeTab === 'consolidated' ||
          activeTab === 'by_teacher' ||
          activeTab === 'by_location') && (
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <div
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white p-0.5 shadow-2xs"
              title="Escolha se as células da grade exibem os nomes dos professores ou os nomes das matérias"
            >
              <span className="px-2 text-[11px] font-semibold text-slate-500 hidden sm:inline">
                Nas células:
              </span>
              <button
                type="button"
                onClick={() => setCellLabelMode('teacher')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  cellLabelMode === 'teacher'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                Professores
              </button>
              <button
                type="button"
                onClick={() => setCellLabelMode('subject')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  cellLabelMode === 'subject'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Matérias
              </button>
            </div>

            <div
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white p-0.5 shadow-2xs"
              title="Escolha se a cor das células segue a cor padrão de cada matéria ou a cor do local"
            >
              <span className="px-2 text-[11px] font-semibold text-slate-500 hidden sm:inline">
                Cores:
              </span>
              <button
                type="button"
                onClick={() => setCellColorMode('subject')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  cellColorMode === 'subject'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Matérias
              </button>
              <button
                type="button"
                onClick={() => setCellColorMode('location')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  cellColorMode === 'location'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                Locais
              </button>
            </div>

            <div ref={locMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setLocMenuOpen((prev) => !prev)}
                aria-expanded={locMenuOpen}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition cursor-pointer shadow-2xs ${
                  locMenuOpen
                    ? 'border-indigo-700 bg-indigo-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <MapPin className="h-4 w-4" />
                <span>Locais</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                    locMenuOpen
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {allAvailableLocationTags.length}
                </span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${
                    locMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {locMenuOpen && (
                <div className="absolute left-0 lg:left-auto lg:right-0 mt-2 w-[340px] sm:w-[420px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40 space-y-3">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Gerenciar Locais de Aula
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Adicione novas salas/espaços, edite o nome ou exclua locais não utilizados ({allAvailableLocationTags.length} ativos).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLocMenuOpen(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {allAvailableLocationTags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto py-0.5">
                      {allAvailableLocationTags.map((tag) => {
                        const theme = getLocationColorTheme(
                          tag,
                          allAvailableLocationTags
                        );
                        const count = teachers.filter((t) =>
                          (t.locations ?? []).some(
                            (l) => l.trim().toLowerCase() === tag.toLowerCase()
                          )
                        ).length;
                        if (editingCatalogLoc === `menu:${tag}`) {
                          return (
                            <form
                              key={tag}
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const clean = editingCatalogLocName
                                  .trim()
                                  .replace(/\s+/g, ' ');
                                if (!clean || renamingCatalogBusy) return;
                                setRenamingCatalogBusy(true);
                                try {
                                  await handleRenameLocationTag(tag, clean);
                                  setEditingCatalogLoc(null);
                                } finally {
                                  setRenamingCatalogBusy(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-indigo-400 bg-white px-2 py-0.5 shadow-xs"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={editingCatalogLocName}
                                onChange={(e) => setEditingCatalogLocName(e.target.value)}
                                aria-label={`Novo nome para ${tag}`}
                                className="w-32 text-[11px] font-semibold text-slate-900 focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={!editingCatalogLocName.trim() || renamingCatalogBusy}
                                title="Salvar novo nome"
                                className="rounded-full bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCatalogLoc(null)}
                                title="Cancelar"
                                className="rounded-full p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </form>
                          );
                        }
                        return (
                          <span
                            key={tag}
                            className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-1 text-[11px] font-semibold ${theme.badge}`}
                          >
                            <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                            <span>{tag}</span>
                            {count > 0 && (
                              <span className="rounded-full bg-white/75 px-1.5 py-0.2 text-[10px] font-bold">
                                {count}
                              </span>
                            )}
                            <button
                              type="button"
                              title={`Editar nome de "${tag}"`}
                              onClick={() => {
                                setEditingCatalogLoc(`menu:${tag}`);
                                setEditingCatalogLocName(tag);
                              }}
                              className="ml-0.5 rounded-full p-0.5 opacity-65 hover:opacity-100 hover:bg-white/80 hover:text-indigo-800 transition cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title={`Excluir local "${tag}"`}
                              onClick={() => handleRemoveLocationTag(tag)}
                              className="rounded-full p-0.5 opacity-65 hover:opacity-100 hover:bg-rose-200/70 hover:text-rose-900 transition cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 py-2">
                      Nenhum local ativo. Adicione um local abaixo ou restaure os padrões.
                    </p>
                  )}

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newMenuLocation.trim()) return;
                      await handleCreateLocationTag(newMenuLocation);
                      setNewMenuLocation('');
                    }}
                    className="flex items-center gap-1.5 border-t border-slate-100 pt-3"
                  >
                    <input
                      type="text"
                      value={newMenuLocation}
                      onChange={(e) => setNewMenuLocation(e.target.value)}
                      placeholder="Novo local (ex.: Sala 5, Lab. Robótica)..."
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />
                    <button
                      type="submit"
                      disabled={!newMenuLocation.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </form>

                  {DEFAULT_LOCATION_TAGS.some(
                    (defTag) =>
                      !allAvailableLocationTags.some(
                        (t) => t.toLowerCase() === defTag.toLowerCase()
                      )
                  ) && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={handleRestoreDefaultLocationTags}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        Restaurar locais padrão
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div ref={siglaMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setSiglaMenuOpen((prev) => !prev)}
                aria-expanded={siglaMenuOpen}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold transition cursor-pointer shadow-2xs ${
                  siglaMenuOpen
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Tag className="h-4 w-4" />
                <span>Siglas de Grupos</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                    siglaMenuOpen
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {activeGroupSiglas.length}
              </span>
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  siglaMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {siglaMenuOpen && (
              <div className="absolute left-0 lg:left-auto lg:right-0 mt-2 w-[340px] sm:w-[400px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl z-40 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Escolher Siglas de Grupos
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Marque as siglas que serão usadas nas grades ({activeGroupSiglas.length}{' '}
                      de {allAvailableGroupSiglas.length} selecionadas).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSiglaMenuOpen(false)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600">
                    Clique para marcar/desmarcar:
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllEnabledSiglas}
                      className="font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Selecionar todas
                    </button>
                    <span className="text-slate-300">•</span>
                    <button
                      type="button"
                      onClick={handleClearEnabledSiglas}
                      className="font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Limpar
                    </button>
                  </div>
                </div>

                {allAvailableGroupSiglas.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto py-0.5">
                    {allAvailableGroupSiglas.map((sigla) => {
                      const isEnabled = activeGroupSiglas.some(
                        (s) => s.toLowerCase() === sigla.toLowerCase()
                      );
                      if (editingCatalogSigla === sigla) {
                        return (
                          <form
                            key={sigla}
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const clean = editingCatalogSiglaName
                                .trim()
                                .replace(/\s+/g, ' ');
                              if (!clean || renamingSiglaBusy) return;
                              setRenamingSiglaBusy(true);
                              try {
                                await handleRenameGroupSigla(sigla, clean);
                                setEditingCatalogSigla(null);
                              } finally {
                                setRenamingSiglaBusy(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-400 bg-white px-2 py-0.5 shadow-xs"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingCatalogSiglaName}
                              onChange={(e) => setEditingCatalogSiglaName(e.target.value)}
                              aria-label={`Novo nome para tag ${sigla}`}
                              className="w-28 text-xs font-bold text-slate-900 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!editingCatalogSiglaName.trim() || renamingSiglaBusy}
                              title="Salvar novo nome"
                              className="rounded bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatalogSigla(null)}
                              title="Cancelar"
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
                          className={`inline-flex items-center rounded-lg border text-xs font-bold transition ${
                            isEnabled
                              ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                              : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300 hover:text-slate-700'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleEnabledSigla(sigla)}
                            className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 cursor-pointer"
                            title={
                              isEnabled
                                ? `Desmarcar "${sigla}" das siglas em uso`
                                : `Usar sigla "${sigla}" na grade`
                            }
                          >
                            <span
                              className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                                isEnabled
                                  ? 'border-white/40 bg-white text-slate-900'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isEnabled && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                            </span>
                            <span>{sigla}</span>
                          </button>
                          <button
                            type="button"
                            title={`Editar tag "${sigla}"`}
                            onClick={() => {
                              setEditingCatalogSigla(sigla);
                              setEditingCatalogSiglaName(sigla);
                            }}
                            className={`p-1 transition cursor-pointer ${
                              isEnabled
                                ? 'text-white/60 hover:text-white'
                                : 'text-slate-400 hover:text-indigo-700'
                            }`}
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title={`Excluir sigla "${sigla}" da lista`}
                            onClick={() => handleRemoveGroupSigla(sigla)}
                            className={`pr-1.5 pl-0.5 py-1 rounded-r-lg cursor-pointer ${
                              isEnabled
                                ? 'text-white/60 hover:text-white'
                                : 'text-slate-400 hover:text-rose-600'
                            }`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-2">
                    Nenhuma sigla cadastrada ainda. Insira uma nova abaixo.
                  </p>
                )}

                {(agrupadaGrupoOptions.agrupadas.length > 0 ||
                  agrupadaGrupoOptions.grupos.length > 0) && (
                  <div className="border-t border-slate-100 pt-2.5 space-y-2 max-h-40 overflow-y-auto">
                    {agrupadaGrupoOptions.agrupadas.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Agrupadas ({agrupadaGrupoOptions.agrupadas.length}) — editar ou apagar:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {agrupadaGrupoOptions.agrupadas.map((ag) =>
                            editingCatalogSigla === `ag:${ag}` ? (
                              <form
                                key={`ag-${ag}`}
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = editingCatalogSiglaName
                                    .trim()
                                    .replace(/\s+/g, ' ');
                                  if (!clean || renamingSiglaBusy) return;
                                  setRenamingSiglaBusy(true);
                                  try {
                                    await handleRenameAgrupada(ag, clean);
                                    setEditingCatalogSigla(null);
                                  } finally {
                                    setRenamingSiglaBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-indigo-400 bg-white px-1.5 py-0.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingCatalogSiglaName}
                                  onChange={(e) => setEditingCatalogSiglaName(e.target.value)}
                                  aria-label={`Novo nome para agrupada ${ag}`}
                                  className="w-20 text-[11px] font-bold text-slate-900 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={!editingCatalogSiglaName.trim() || renamingSiglaBusy}
                                  className="rounded bg-indigo-600 p-0.5 text-white cursor-pointer"
                                >
                                  <Check className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCatalogSigla(null)}
                                  className="rounded p-0.5 text-slate-500 cursor-pointer"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </form>
                            ) : (
                              <span
                                key={`ag-${ag}`}
                                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100 pl-2 pr-1 py-0.5 text-[11px] font-bold text-slate-800"
                              >
                                <span>{ag}</span>
                                <button
                                  type="button"
                                  title={`Editar agrupada "${ag}"`}
                                  onClick={() => {
                                    setEditingCatalogSigla(`ag:${ag}`);
                                    setEditingCatalogSiglaName(ag);
                                  }}
                                  className="rounded p-0.5 text-slate-400 hover:text-indigo-700 cursor-pointer"
                                >
                                  <Edit3 className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  title={`Deletar agrupada "${ag}"`}
                                  onClick={() => handleDeleteAgrupada(ag)}
                                  className="rounded p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}

                    {agrupadaGrupoOptions.grupos.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                          Grupos ({agrupadaGrupoOptions.grupos.length}) — editar ou apagar:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {agrupadaGrupoOptions.grupos.map((gr) =>
                            editingCatalogSigla === `gr:${gr}` ? (
                              <form
                                key={`gr-${gr}`}
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const clean = editingCatalogSiglaName
                                    .trim()
                                    .replace(/\s+/g, ' ');
                                  if (!clean || renamingSiglaBusy) return;
                                  setRenamingSiglaBusy(true);
                                  try {
                                    await handleRenameGrupo(gr, clean);
                                    setEditingCatalogSigla(null);
                                  } finally {
                                    setRenamingSiglaBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-indigo-400 bg-white px-1.5 py-0.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingCatalogSiglaName}
                                  onChange={(e) => setEditingCatalogSiglaName(e.target.value)}
                                  aria-label={`Novo nome para grupo ${gr}`}
                                  className="w-20 text-[11px] font-bold text-slate-900 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={!editingCatalogSiglaName.trim() || renamingSiglaBusy}
                                  className="rounded bg-indigo-600 p-0.5 text-white cursor-pointer"
                                >
                                  <Check className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCatalogSigla(null)}
                                  className="rounded p-0.5 text-slate-500 cursor-pointer"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </form>
                            ) : (
                              <span
                                key={`gr-${gr}`}
                                className="inline-flex items-center gap-0.5 rounded-md border border-indigo-200 bg-indigo-50 pl-2 pr-1 py-0.5 text-[11px] font-bold text-indigo-900"
                              >
                                <span>{gr}</span>
                                <button
                                  type="button"
                                  title={`Editar grupo "${gr}"`}
                                  onClick={() => {
                                    setEditingCatalogSigla(`gr:${gr}`);
                                    setEditingCatalogSiglaName(gr);
                                  }}
                                  className="rounded p-0.5 text-indigo-400 hover:text-indigo-700 cursor-pointer"
                                >
                                  <Edit3 className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  title={`Deletar grupo "${gr}"`}
                                  onClick={() => handleDeleteGrupo(gr)}
                                  className="rounded p-0.5 text-indigo-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newPageSigla.trim()) return;
                    await handleCreateGroupSigla(newPageSigla);
                    setNewPageSigla('');
                  }}
                  className="flex items-center gap-1.5 border-t border-slate-100 pt-3"
                >
                  <input
                    type="text"
                    value={newPageSigla}
                    onChange={(e) => setNewPageSigla(e.target.value)}
                    placeholder="Nova sigla (ex.: G3, 5ºB)..."
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <button
                    type="submit"
                    disabled={!newPageSigla.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Inserir
                  </button>
                </form>
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* ABA 1: GRADE CONSOLIDADA */}
      {activeTab === 'consolidated' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
            {/* Seletor de segmento */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs">
              {SEGMENT_LIST.map((seg) => {
                const active = matrixSegment === seg.key;
                return (
                  <button
                    key={seg.key}
                    type="button"
                    onClick={() => setMatrixSegment(seg.key)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                      active
                        ? `${seg.accentBg} ${seg.accentOnBg} shadow-2xs`
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {seg.name}
                  </button>
                );
              })}
            </div>

            {/* Busca e filtro por local na matriz */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <div className="relative flex-1 sm:w-56">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <select
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  <option value="all">Todos os locais</option>
                  <option value="__none__">Sem sala (precisa definir)</option>
                  {allAvailableLocationTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
              <div className="relative flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar professor, disciplina ou local..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
            </div>
          </div>

          {(agrupadaGrupoOptions.agrupadas.length > 0 ||
            agrupadaGrupoOptions.grupos.length > 0 ||
            selectedAgrupadas.length > 0 ||
            selectedGrupos.length > 0) && (
            <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs no-print flex flex-wrap items-center justify-between gap-2">
              <AgrupadaGrupoFilterBar
                availableAgrupadas={agrupadaGrupoOptions.agrupadas}
                availableGrupos={agrupadaGrupoOptions.grupos}
                selectedAgrupadas={selectedAgrupadas}
                selectedGrupos={selectedGrupos}
                onChangeSelectedAgrupadas={setSelectedAgrupadas}
                onChangeSelectedGrupos={setSelectedGrupos}
                onRenameAgrupada={handleRenameAgrupada}
                onDeleteAgrupada={handleDeleteAgrupada}
                onRenameGrupo={handleRenameGrupo}
                onDeleteGrupo={handleDeleteGrupo}
              />
              {teachers.some(
                (t) =>
                  (t.groups ?? []).some((g) => g.trim() && !isNoGroupTag(g)) ||
                  Object.values(t.slotGroups ?? {}).some(
                    (v) => v.trim() && !isNoGroupTag(v)
                  )
              ) && (
                <button
                  type="button"
                  onClick={handleClearAllTeacherGroupsGlobal}
                  title="Retira todas as agrupadas e grupos de todos os professores e aulas (mantendo horários e salas)"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Retirar todos os grupos e agrupadas</span>
                </button>
              )}
            </div>
          )}

          <div
            data-image-capture
            className="rounded-2xl border border-slate-200 bg-white shadow-sm print-card"
          >
            <div
              className={`sticky top-16 z-20 rounded-t-2xl px-5 py-3.5 border-b ${currentMatrixSegment.accentBorder} ${currentMatrixSegment.accentSoft} flex flex-wrap items-center justify-between gap-2 print-sticky-reset`}
            >
              <div>
                <h2 className={`text-sm font-bold ${currentMatrixSegment.accentText}`}>
                  Disponibilidade Consolidada — {currentMatrixSegment.name}
                </h2>
                <p className="text-xs text-slate-600 no-print">
                  <strong>Arraste um professor</strong> para movimentá-lo entre horários, ou{' '}
                  <strong>clique na célula</strong> para adicionar, mover, excluir ou resetar.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <GridImageActions
                  title={`Grade Consolidada — ${currentMatrixSegment.name}`}
                  fileBaseName={`grade-consolidada-${currentMatrixSegment.shortName}`}
                  printLabel="Imprimir Grade"
                />
                <div className="no-print">{historyControls}</div>
                <label className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showFreeSpaces}
                    onChange={(e) => setShowFreeSpaces(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Indicar espaços livres</span>
                </label>
                <label className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={restrictDragToOriginal}
                    onChange={(e) => setRestrictDragToOriginal(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Restringir arrastar à oferta</span>
                </label>
                <label
                  className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none"
                  title="Quando marcado, mostra também disponibilidades de professores que ainda não estão vinculados a nenhuma turma/agrupada ou grupo."
                >
                  <input
                    type="checkbox"
                    checked={showWithoutGroup}
                    onChange={(e) => setShowWithoutGroup(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Mostrar sem turma/grupo</span>
                </label>
                <label
                  className="no-print inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none"
                  title="Quando marcado, mostra também disponibilidades de professores que ainda não possuem sala atribuída."
                >
                  <input
                    type="checkbox"
                    checked={showWithoutRoom}
                    onChange={(e) => setShowWithoutRoom(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Mostrar sem sala</span>
                </label>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${currentMatrixSegment.badgeClasses}`}
                >
                  {matrixTeachers.length}{' '}
                  {matrixTeachers.length === 1 ? 'professor exibido' : 'professores exibidos'}
                </span>
              </div>
            </div>

            {draggedTeacher && matrixDrag && (
              <div className="px-5 py-2 bg-emerald-600 text-white text-xs font-medium flex items-center justify-between gap-2 no-print">
                <span className="flex items-center gap-2">
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                  Movendo <strong>{draggedTeacher.name}</strong> — solte em um horário
                  destacado em verde (disponibilidade oferecida pelo professor)
                  {!restrictDragToOriginal && ' ou em qualquer outro horário permitido'}.
                </span>
              </div>
            )}

            {/* Legenda de cores por matéria ou por local de aula */}
            {cellColorMode === 'subject' ? (
              <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 mr-1">
                  <BookOpen className="h-3 w-3 text-emerald-600" />
                  Cores por matéria:
                </span>
                {SUBJECT_COLOR_LEGEND.map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold print-chip ${item.theme.badge}`}
                  >
                    <span className={`h-2 w-2 rounded-full shrink-0 ${item.theme.dot}`} />
                    {item.label}
                  </span>
                ))}
              </div>
            ) : (
              (() => {
                const usedLocs = Array.from(
                  new Set(
                    teachers
                      .filter((t) => t.segments.includes(matrixSegment))
                      .flatMap((t) => getAllTeacherLocations(t))
                  )
                );
                const legendTags =
                  usedLocs.length > 0 ? usedLocs : allAvailableLocationTags;
                return (
                  <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 mr-1">
                      <MapPin className="h-3 w-3 text-indigo-500" />
                      Cores por local (passe o mouse no professor):
                    </span>
                    {legendTags.map((tag) => {
                      const theme = getLocationColorTheme(tag, allAvailableLocationTags);
                      const isSelectedFilter =
                        locationFilter.toLowerCase() === tag.toLowerCase();
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setLocationFilter(isSelectedFilter ? 'all' : tag)
                          }
                          title={
                            isSelectedFilter
                              ? 'Clique para remover filtro de local'
                              : `Clique para filtrar apenas "${tag}"`
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${theme.badge} ${
                            isSelectedFilter ? 'ring-2 ring-slate-900/30 shadow-2xs' : 'opacity-90 hover:opacity-100'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                          {tag}
                        </button>
                      );
                    })}
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      Sem local
                    </span>
                  </div>
                );
              })()
            )}

            <div className="overflow-x-auto rounded-b-2xl print-scroll-reset">
              {groupSlotsByPeriod(currentMatrixSegment.slots).map(
                (periodGroup, pIdx) => (
                  <div
                    key={periodGroup.key}
                    data-shift-block
                    data-shift-label={
                      periodGroup.label
                        ? `${currentMatrixSegment.shortName}-${periodGroup.key}`
                        : currentMatrixSegment.shortName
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
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                                {periodGroup.key === 'manha' ? (
                                  <>
                                    <Sun className="h-3.5 w-3.5 text-amber-500" />
                                    Turno da Manhã
                                  </>
                                ) : (
                                  <>
                                    <Sunset className="h-3.5 w-3.5 text-orange-500" />
                                    Turno da Tarde
                                    {matrixSegment === 'fund2' &&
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
                              slot.note ? 'bg-indigo-50/20' : 'hover:bg-slate-50/50'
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
                                  className="py-2 px-1.5 align-top bg-slate-50/70"
                                >
                                  <div className="flex h-12 items-center justify-center rounded-xl border border-dashed border-slate-200 text-slate-400 text-[11px] gap-1">
                                    <Lock className="h-3 w-3" />
                                    <span>Só quarta</span>
                                  </div>
                                </td>
                              );
                            }

                            const available = matrixTeachers.filter(
                              (t) =>
                                (t.availability[matrixSegment]?.[day.key] ?? []).includes(
                                  slot.id
                                ) &&
                                (locationFilter === 'all' ||
                                  teacherSlotMatchesLocation(
                                    t,
                                    locationFilter,
                                    matrixSegment,
                                    day.key,
                                    slot.id
                                  )) &&
                                slotMatchesAgrupadaGrupoFilter(
                                  t,
                                  matrixSegment,
                                  day.key,
                                  slot.id,
                                  selectedAgrupadas,
                                  selectedGrupos
                                ) &&
                                (showWithoutGroup ||
                                  getSlotGroup(t, matrixSegment, day.key, slot.id).trim().length >
                                    0) &&
                                (showWithoutRoom ||
                                  getEffectiveSlotLocations(t, matrixSegment, day.key, slot.id)
                                    .length > 0)
                            );

                            const cellRoomConflicts =
                              available.length > 0
                                ? getCellRoomConflicts(
                                    allRoomConflicts,
                                    matrixSegment,
                                    day.key,
                                    slot.id
                                  ).filter((rc) =>
                                    available.some(
                                      (t) =>
                                        t.id === rc.teacherA.id ||
                                        t.id === rc.teacherB.id
                                    )
                                  )
                                : [];
                            const hasCellRoomConflict = cellRoomConflicts.length > 0;
                            const hasCellTeacherOverlap = available.some(
                              (t) =>
                                getCellOverlaps(
                                  teacherOverlapsMap.get(t.id) ?? [],
                                  matrixSegment,
                                  day.key,
                                  slot.id
                                ).length > 0
                            );
                            const slotOccupancy = showFreeSpaces
                              ? getSlotLocationOccupancy(
                                  teachers,
                                  allAvailableLocationTags,
                                  day.key,
                                  slot,
                                  matrixSegment
                                )
                              : null;
                            const isEmptySlotTrulyFree =
                              Boolean(slotOccupancy) &&
                              (slotOccupancy?.free.length ?? 0) > 0 &&
                              available.length === 0 &&
                              (slotOccupancy?.occupiedElsewhere.length ?? 0) === 0;

                            const cellKey = `${matrixSegment}_${day.key}_${slot.id}`;
                            const isDragSourceCell =
                              matrixDrag?.segment === matrixSegment &&
                              matrixDrag?.fromDay === day.key &&
                              matrixDrag?.fromSlotId === slot.id;
                            const isDraggedOfferedHere =
                              draggedTeacher &&
                              matrixDrag?.segment === matrixSegment &&
                              (
                                getOriginalAvailability(draggedTeacher)[matrixSegment]?.[
                                  day.key
                                ] ?? []
                              ).includes(slot.id);
                            const dragMoveConflict =
                              matrixDrag &&
                              draggedTeacher &&
                              matrixDrag.segment === matrixSegment &&
                              !isDragSourceCell
                                ? findTeacherMoveConflict(
                                    draggedTeacher.availability,
                                    matrixDrag.segment,
                                    matrixDrag.fromDay,
                                    matrixDrag.fromSlotId,
                                    matrixSegment,
                                    day.key,
                                    slot.id
                                  )
                                : null;
                            const agConflict =
                              matrixDrag &&
                              draggedTeacher &&
                              matrixDrag.segment === matrixSegment &&
                              !isDragSourceCell
                                ? findAgrupadaGrupoTimeConflict(
                                    teachers,
                                    draggedTeacher,
                                    matrixSegment,
                                    day.key,
                                    slot.id,
                                    {
                                      fromSegment: matrixDrag.segment,
                                      fromDay: matrixDrag.fromDay,
                                      fromSlotId: matrixDrag.fromSlotId,
                                    }
                                  )
                                : null;
                            const isValidDrop =
                              Boolean(matrixDrag) &&
                              matrixDrag?.segment === matrixSegment &&
                              !isDragSourceCell &&
                              !dragMoveConflict &&
                              !agConflict &&
                              (!restrictDragToOriginal || Boolean(isDraggedOfferedHere));
                            const isDragOver = matrixDragOverKey === cellKey;

                            return (
                              <td key={day.key} className="py-1.5 px-1.5 align-top">
                                <div
                                  role="button"
                                  tabIndex={0}
                                  title={
                                    dragMoveConflict && draggedTeacher
                                      ? `Bloqueado: ${draggedTeacher.name} já tem aula em ${SEGMENTS[dragMoveConflict.segment].shortName} (${dragMoveConflict.slot.label})`
                                      : agConflict
                                        ? `Bloqueado: "${agConflict.displayTag}" já está com ${agConflict.otherTeacher.name} em ${getDayShort(day.key)} ${agConflict.otherSlot.label} (${SEGMENTS[agConflict.otherSegment].shortName})`
                                        : undefined
                                  }
                                  onClick={() => {
                                    setCellMoveTeacherId(null);
                                    setCellMoveTarget('');
                                    setCellAddTeacherId('');
                                    setCellAddLocation(
                                      locationFilter !== 'all' && locationFilter !== '__none__'
                                        ? locationFilter
                                        : ''
                                    );
                                    setSelectedCellRef({
                                      segment: matrixSegment,
                                      day: day.key,
                                      slotId: slot.id,
                                      useFilters: true,
                                      ...(locationFilter !== 'all'
                                        ? {
                                            preferredLocation:
                                              locationFilter === '__none__'
                                                ? undefined
                                                : locationFilter,
                                            locationKeyFilter:
                                              locationFilter === '__none__'
                                                ? '__unassigned__'
                                                : locationFilter,
                                          }
                                        : {}),
                                    });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setCellAddTeacherId('');
                                      setCellAddLocation(
                                        locationFilter !== 'all' && locationFilter !== '__none__'
                                          ? locationFilter
                                          : ''
                                      );
                                      setSelectedCellRef({
                                        segment: matrixSegment,
                                        day: day.key,
                                        slotId: slot.id,
                                        useFilters: true,
                                        ...(locationFilter !== 'all'
                                          ? {
                                              preferredLocation:
                                                locationFilter === '__none__'
                                                  ? undefined
                                                  : locationFilter,
                                              locationKeyFilter:
                                                locationFilter === '__none__'
                                                  ? '__unassigned__'
                                                  : locationFilter,
                                            }
                                          : {}),
                                      });
                                    }
                                  }}
                                  onDragOver={(e) => {
                                    if (isValidDrop) {
                                      e.preventDefault();
                                      e.dataTransfer.dropEffect = 'move';
                                      setMatrixDragOverKey(cellKey);
                                    } else if (matrixDragOverKey === cellKey) {
                                      setMatrixDragOverKey(null);
                                    }
                                  }}
                                  onDragLeave={() => {
                                    if (matrixDragOverKey === cellKey) {
                                      setMatrixDragOverKey(null);
                                    }
                                  }}
                                  onDrop={(e) => {
                                    if (!isValidDrop) return;
                                    e.preventDefault();
                                    handleMatrixDrop(day.key, slot.id);
                                  }}
                                  className={`w-full min-h-[52px] rounded-xl border p-1.5 text-left transition ${
                                    dragMoveConflict || agConflict
                                      ? 'border-rose-300 bg-rose-50/45 opacity-70 cursor-not-allowed'
                                      : isDragOver && isValidDrop
                                        ? 'border-emerald-500 bg-emerald-100 ring-2 ring-emerald-400 shadow-sm cursor-pointer'
                                        : isValidDrop && isDraggedOfferedHere
                                          ? 'border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-300/80 cursor-pointer'
                                          : hasCellRoomConflict
                                            ? 'border-rose-400 bg-rose-50/80 ring-1 ring-rose-300 hover:border-rose-500 cursor-pointer'
                                            : hasCellTeacherOverlap
                                              ? 'border-amber-400 bg-amber-50/80 ring-1 ring-amber-300 hover:border-amber-500 cursor-pointer'
                                              : available.length > 0
                                                ? 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-xs cursor-pointer'
                                                : isEmptySlotTrulyFree
                                                  ? 'border-emerald-200 bg-emerald-50/55 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer'
                                                  : 'border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                >
                                  {available.length === 0 ? (
                                    <span className="text-[11px] text-slate-400">
                                      <span className="no-print">
                                        {isValidDrop && isDraggedOfferedHere
                                          ? 'Soltar aqui (oferta do prof.)'
                                          : showFreeSpaces && slotOccupancy && slotOccupancy.free.length > 0
                                            ? 'Horário vago neste seg.'
                                            : 'Nenhum (+)'}
                                      </span>
                                      <span className="print-only text-slate-300">—</span>
                                    </span>
                                  ) : (
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        <span
                                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${currentMatrixSegment.badgeClasses}`}
                                        >
                                          {available.length}{' '}
                                          {available.length === 1 ? 'aula' : 'aulas'}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1">
                                          {hasCellRoomConflict && (
                                            <span
                                              className="inline-flex items-center gap-0.5 rounded-full bg-rose-200 px-1.5 py-0.5 text-[9px] font-bold text-rose-950"
                                              title={cellRoomConflicts
                                                .map(
                                                  (rc) =>
                                                    `${rc.location}: ${rc.teacherA.name} × ${rc.teacherB.name}`
                                                )
                                                .join(' | ')}
                                            >
                                              <AlertTriangle className="h-2.5 w-2.5" />
                                              Sala
                                            </span>
                                          )}
                                          {hasCellTeacherOverlap && (
                                            <span
                                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold text-amber-950"
                                              title="Professor com aulas sobrepostas neste mesmo horário"
                                            >
                                              <AlertTriangle className="h-2.5 w-2.5" />
                                              Prof. 2x
                                            </span>
                                          )}
                                          {available.some(
                                            (t) =>
                                              getEffectiveSlotLocations(
                                                t,
                                                matrixSegment,
                                                day.key,
                                                slot.id
                                              ).length === 0
                                          ) && (
                                            <span
                                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[9px] font-bold text-amber-900"
                                              title="Há professor disponível neste horário sem sala definida (não ocupa nenhum local — precisa ter uma sala)"
                                            >
                                              <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
                                              Sem sala
                                            </span>
                                          )}
                                          {isValidDrop && isDraggedOfferedHere && (
                                            <span className="text-[9px] font-bold text-emerald-700">
                                              Oferta
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {available.map((t) => {
                                          const origHas = (
                                            getOriginalAvailability(t)[matrixSegment]?.[
                                              day.key
                                            ] ?? []
                                          ).includes(slot.id);
                                          const tLocs = getEffectiveSlotLocations(
                                            t,
                                            matrixSegment,
                                            day.key,
                                            slot.id
                                          );
                                          const isNoRoom = tLocs.length === 0;
                                          const explicitSlotLoc =
                                            getExplicitSlotLocation(
                                              t,
                                              matrixSegment,
                                              day.key,
                                              slot.id
                                            );
                                          const primaryTheme =
                                            tLocs.length > 0
                                              ? getLocationColorTheme(
                                                  tLocs[0],
                                                  allAvailableLocationTags
                                                )
                                              : null;
                                          const subjectTheme =
                                            cellColorMode === 'subject'
                                              ? getSubjectColorTheme(t.subjects)
                                              : null;
                                          const chipTheme = subjectTheme ?? primaryTheme;
                                          const extraLocs = tLocs.slice(1);
                                          const slotGroup = getSlotGroup(
                                            t,
                                            matrixSegment,
                                            day.key,
                                            slot.id
                                          );
                                          const tCellOverlaps = getCellOverlaps(
                                            teacherOverlapsMap.get(t.id) ?? [],
                                            matrixSegment,
                                            day.key,
                                            slot.id
                                          );
                                          const tCellRoomConflicts =
                                            getTeacherRoomConflictsForCell(
                                              allRoomConflicts,
                                              t.id,
                                              matrixSegment,
                                              day.key,
                                              slot.id
                                            );
                                          const displayLabel = getCellDisplayLabel(
                                            t,
                                            cellLabelMode
                                          );
                                          return (
                                            <span
                                              key={t.id}
                                              draggable
                                              onDragStart={(e) => {
                                                e.stopPropagation();
                                                hideTeacherLocationTip();
                                                e.dataTransfer.effectAllowed = 'move';
                                                setMatrixDrag({
                                                  teacherId: t.id,
                                                  segment: matrixSegment,
                                                  fromDay: day.key,
                                                  fromSlotId: slot.id,
                                                });
                                              }}
                                              onDragEnd={() => {
                                                setMatrixDrag(null);
                                                setMatrixDragOverKey(null);
                                              }}
                                              onMouseEnter={(e) =>
                                                showTeacherLocationTip(t, e, slotGroup, {
                                                  segment: matrixSegment,
                                                  day: day.key,
                                                  slotId: slot.id,
                                                })
                                              }
                                              onMouseLeave={hideTeacherLocationTip}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                hideTeacherLocationTip();
                                                setCellMoveTeacherId(null);
                                                setCellSlotLocTeacherId(null);
                                                setCellSiglaTeacherId(null);
                                                setCellMoveTarget('');
                                                setCellAddTeacherId('');
                                                setCellAddLocation('');
                                                setSelectedCellRef({
                                                  segment: matrixSegment,
                                                  day: day.key,
                                                  slotId: slot.id,
                                                  focusTeacherId: t.id,
                                                  useFilters: true,
                                                  ...(locationFilter !== 'all'
                                                    ? {
                                                        preferredLocation:
                                                          locationFilter === '__none__'
                                                            ? undefined
                                                            : locationFilter,
                                                        locationKeyFilter:
                                                          locationFilter === '__none__'
                                                            ? '__unassigned__'
                                                            : locationFilter,
                                                      }
                                                    : {}),
                                                });
                                              }}
                                              className={`inline-flex items-center gap-1 max-w-full truncate rounded-md border px-1.5 py-0.5 text-[11px] font-semibold cursor-grab active:cursor-grabbing transition hover:brightness-95 print-chip ${
                                                chipTheme
                                                  ? `${chipTheme.badge} ${!origHas || isNoRoom ? 'border-dashed' : ''}`
                                                  : isNoRoom
                                                    ? 'border-dashed border-amber-400 bg-amber-50/90 text-amber-950 hover:bg-amber-100/80'
                                                    : origHas
                                                      ? 'border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200/70'
                                                      : 'border-dashed border-sky-300 bg-sky-50 text-sky-900'
                                              } ${
                                                tCellRoomConflicts.length > 0
                                                  ? 'ring-1 ring-rose-500'
                                                  : tCellOverlaps.length > 0
                                                    ? 'ring-1 ring-amber-500'
                                                    : isNoRoom && chipTheme
                                                      ? 'ring-1 ring-amber-400'
                                                      : ''
                                              }`}
                                              title={`${t.name} (${t.subjects})${
                                                slotGroup ? ` • Grupo: ${slotGroup}` : ''
                                              } • ${
                                                isNoRoom
                                                  ? 'Sem sala (disponível, precisa definir uma sala — não ocupa nenhum local)'
                                                  : `${explicitSlotLoc ? 'Sala deste horário' : 'Local'}: ${tLocs.join(' | ')}`
                                              }${
                                                tCellRoomConflicts.length > 0
                                                  ? ' • CONFLITO DE SALA'
                                                  : ''
                                              }${
                                                tCellOverlaps.length > 0
                                                  ? ' • SOBREPOSIÇÃO DO PROFESSOR'
                                                  : ''
                                              } (clique para gerenciar horário/sala/sigla)`}
                                            >
                                              <GripVertical className="h-2.5 w-2.5 opacity-45 shrink-0 no-print" />
                                              {(primaryTheme || chipTheme) && (
                                                <span
                                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                                    subjectTheme && primaryTheme
                                                      ? primaryTheme.dot
                                                      : (chipTheme ?? primaryTheme)!.dot
                                                  }`}
                                                />
                                              )}
                                              <span className="truncate print-chip">
                                                {displayLabel}
                                              </span>
                                              {slotGroup && (
                                                <GroupTagBadge value={slotGroup} size="xs" />
                                              )}
                                              {explicitSlotLoc && (
                                                <span className="rounded bg-white/85 border border-current/25 px-1 py-0.2 text-[8.5px] font-bold leading-none truncate max-w-[54px] shrink-0">
                                                  {explicitSlotLoc}
                                                </span>
                                              )}
                                              {isNoRoom && (
                                                <span className="rounded bg-amber-200/95 border border-amber-400/80 px-1 py-0.2 text-[8.5px] font-bold text-amber-950 leading-none shrink-0">
                                                  Sem sala
                                                </span>
                                              )}
                                              {extraLocs.map((extraLoc) => (
                                                <span
                                                  key={extraLoc}
                                                  className={`h-2 w-2 rounded-full shrink-0 ${getLocationColorTheme(extraLoc, allAvailableLocationTags).dot}`}
                                                />
                                              ))}
                                              {tCellRoomConflicts.length > 0 && (
                                                <AlertTriangle className="h-3 w-3 text-rose-600 shrink-0" />
                                              )}
                                              {tCellOverlaps.length > 0 && (
                                                <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                                              )}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                  {showFreeSpaces && slotOccupancy && (
                                    <div className="mt-1.5 pt-1 border-t border-slate-200/70 space-y-0.5">
                                      {slotOccupancy.free.length === 0 ? (
                                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-800 print-chip">
                                          Sem espaço livre
                                        </span>
                                      ) : (
                                        <div
                                          className="rounded-lg border border-emerald-200/80 bg-emerald-50/75 px-1.5 py-1 text-[9px] text-emerald-900"
                                          title={`Espaços livres (${slotOccupancy.free.length}): ${slotOccupancy.free.join(', ')}${slotOccupancy.occupiedElsewhere.length > 0 ? ` | Ocupado em outro seg.: ${slotOccupancy.occupiedElsewhere.map((o) => `${o.location} (${o.occupants.map((occ) => `${occ.teacher.name.split(' ')[0]} ${SEGMENTS[occ.segment].shortName} ${occ.slot.label}`).join(', ')})`).join('; ')}` : ''}`}
                                        >
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="font-bold text-emerald-800">
                                              Livres ({slotOccupancy.free.length}):
                                            </span>
                                            {slotOccupancy.free.slice(0, 2).map((loc) => (
                                              <span
                                                key={loc}
                                                className="rounded bg-white/90 border border-emerald-200 px-1 py-0.2 text-[9px] font-semibold text-emerald-800 truncate max-w-[78px] print-chip"
                                              >
                                                {loc}
                                              </span>
                                            ))}
                                            {slotOccupancy.free.length > 2 && (
                                              <span className="font-bold text-emerald-700">
                                                +{slotOccupancy.free.length - 2}
                                              </span>
                                            )}
                                          </div>
                                          {slotOccupancy.occupiedElsewhere.length > 0 && (
                                            <div className="text-[8.5px] font-medium text-amber-800 truncate mt-0.5">
                                              Outro seg.:{' '}
                                              {slotOccupancy.occupiedElsewhere
                                                .slice(0, 2)
                                                .map((o) => o.location)
                                                .join(', ')}
                                              {slotOccupancy.occupiedElsewhere.length > 2
                                                ? ` +${slotOccupancy.occupiedElsewhere.length - 2}`
                                                : ''}
                                            </div>
                                          )}
                                        </div>
                                      )}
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
        </div>
      )}

      {/* ABA: HORÁRIOS APENAS DO PROFESSOR SELECIONADO */}
      {activeTab === 'by_teacher' && (
        <AdminByTeacherView
          teachers={teachers}
          selectedTeacherId={selectedViewTeacherId}
          onSelectTeacherId={setSelectedViewTeacherId}
          segmentFilter={segmentFilter}
          onChangeSegmentFilter={setSegmentFilter}
          availableAgrupadas={agrupadaGrupoOptions.agrupadas}
          availableGrupos={agrupadaGrupoOptions.grupos}
          selectedAgrupadas={selectedAgrupadas}
          selectedGrupos={selectedGrupos}
          onChangeSelectedAgrupadas={setSelectedAgrupadas}
          onChangeSelectedGrupos={setSelectedGrupos}
          onRenameAgrupada={handleRenameAgrupada}
          onDeleteAgrupada={handleDeleteAgrupada}
          onRenameGrupo={handleRenameGrupo}
          onDeleteGrupo={handleDeleteGrupo}
          allAvailableLocationTags={allAvailableLocationTags}
          activeGroupSiglas={allAvailableGroupSiglas}
          cellLabelMode={cellLabelMode}
          cellColorMode={cellColorMode}
          onChangeTeacherLocations={handleChangeTeacherLocations}
          onCreateLocationTag={handleCreateLocationTag}
          onRenameLocationTag={handleRenameLocationTag}
          onDeleteLocationTag={handleRemoveLocationTag}
          onSetTeacherSlotLocation={handleSetSpecificSlotLocation}
          onAddTeacherSlotWithLocation={handleAddTeacherSlotWithLocation}
          onChangeTeacherGroups={handleChangeTeacherGroups}
          onCreateGroupSigla={handleCreateGroupSigla}
          onRenameGroupSigla={handleRenameGroupSigla}
          onDeleteGroupSigla={handleRemoveGroupSigla}
          onOpenCellModal={(
            segment,
            day,
            slotId,
            preferredLocation,
            preferredTeacherId,
            options
          ) => {
            setCellMoveTeacherId(null);
            setCellSiglaTeacherId(null);
            setCellMoveTarget('');
            setCellAddTeacherId(preferredTeacherId ?? '');
            setCellAddLocation(preferredLocation ?? '');
            setSelectedCellRef({
              segment,
              day,
              slotId,
              preferredLocation,
              focusTeacherId: options?.focusTeacherId,
              locationKeyFilter: options?.locationKeyFilter,
              locationKeysFilter: options?.locationKeysFilter,
              useFilters: options?.useFilters,
            });
          }}
          onOpenTeacherModal={(teacherId) => setManageTeacherId(teacherId)}
          onResetTeacher={handleResetTeacher}
          onHoverTeacher={showTeacherLocationTip}
          onLeaveTeacher={hideTeacherLocationTip}
          historyControls={historyControls}
        />
      )}

      {/* ABA: HORÁRIOS POR LOCAL INSERINDO TODOS OS PROFESSORES */}
      {activeTab === 'by_location' && (
        <AdminByLocationView
          teachers={teachers}
          availableAgrupadas={agrupadaGrupoOptions.agrupadas}
          availableGrupos={agrupadaGrupoOptions.grupos}
          selectedAgrupadas={selectedAgrupadas}
          selectedGrupos={selectedGrupos}
          onChangeSelectedAgrupadas={setSelectedAgrupadas}
          onChangeSelectedGrupos={setSelectedGrupos}
          onRenameAgrupada={handleRenameAgrupada}
          onDeleteAgrupada={handleDeleteAgrupada}
          onRenameGrupo={handleRenameGrupo}
          onDeleteGrupo={handleDeleteGrupo}
          allAvailableLocationTags={allAvailableLocationTags}
          cellLabelMode={cellLabelMode}
          cellColorMode={cellColorMode}
          restrictDragToOriginal={restrictDragToOriginal}
          onChangeRestrictDragToOriginal={setRestrictDragToOriginal}
          showWithoutGroup={showWithoutGroup}
          onChangeShowWithoutGroup={setShowWithoutGroup}
          showWithoutRoom={showWithoutRoom}
          onChangeShowWithoutRoom={setShowWithoutRoom}
          onMoveTeacherSlot={handleMoveTeacherSlotFromView}
          onCreateLocationTag={handleCreateLocationTag}
          onRenameLocationTag={handleRenameLocationTag}
          onDeleteLocationTag={handleRemoveLocationTag}
          onOpenCellModal={(
            segment,
            day,
            slotId,
            preferredLocation,
            preferredTeacherId,
            options
          ) => {
            setCellMoveTeacherId(null);
            setCellSiglaTeacherId(null);
            setCellMoveTarget('');
            setCellAddTeacherId(preferredTeacherId ?? '');
            setCellAddLocation(preferredLocation ?? '');
            setSelectedCellRef({
              segment,
              day,
              slotId,
              preferredLocation,
              focusTeacherId: options?.focusTeacherId,
              locationKeyFilter: options?.locationKeyFilter,
              locationKeysFilter: options?.locationKeysFilter,
              useFilters: options?.useFilters,
            });
          }}
          onSelectTeacherView={(teacherId) => {
            hideTeacherLocationTip();
            setSelectedViewTeacherId(teacherId);
            setActiveTab('by_teacher');
          }}
          onHoverTeacher={showTeacherLocationTip}
          onLeaveTeacher={hideTeacherLocationTip}
          historyControls={historyControls}
        />
      )}

      {/* ABA: TODOS OS LOCAIS LIVRES DA ESCOLA NUMA MESMA TABELA */}
      {activeTab === 'free_locations' && (
        <AdminFreeLocationsView
          teachers={teachers}
          allAvailableLocationTags={allAvailableLocationTags}
          patioEntries={patioEntries}
          onOpenCellModal={(
            segment,
            day,
            slotId,
            preferredLocation,
            preferredTeacherId,
            options
          ) => {
            setCellMoveTeacherId(null);
            setCellSiglaTeacherId(null);
            setCellMoveTarget('');
            setCellAddTeacherId(preferredTeacherId ?? '');
            setCellAddLocation(preferredLocation ?? '');
            setSelectedCellRef({
              segment,
              day,
              slotId,
              preferredLocation,
              focusTeacherId: options?.focusTeacherId,
              locationKeyFilter: options?.locationKeyFilter,
              locationKeysFilter: options?.locationKeysFilter,
              useFilters: options?.useFilters,
            });
          }}
          onJumpToLocationView={() => setActiveTab('by_location')}
          historyControls={historyControls}
        />
      )}

      {/* ABA: PÁTIO POR AGRUPADA COM VERIFICAÇÃO DE QUADRA LIVRE/OCUPADA */}
      {activeTab === 'patio_agrupadas' && (
        <AdminPatioAgrupadasView
          teachers={teachers}
          availableAgrupadas={agrupadaGrupoOptions.agrupadas}
          allAvailableLocationTags={allAvailableLocationTags}
          patioEntries={patioEntries}
          onUpsertPatioEntries={async (items) => {
            const next = await upsertPatioScheduleEntries(items, patioEntries);
            setPatioEntries(next);
          }}
          onDeletePatioEntry={async (id) => {
            const next = await deletePatioScheduleEntry(id, patioEntries);
            setPatioEntries(next);
          }}
          historyControls={historyControls}
        />
      )}

      {/* ABA: LISTA DE PROFESSORES */}
      {activeTab === 'teachers' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row gap-2 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, disciplina, local ou observação..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
              <div className="relative sm:w-56">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <select
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 h-full"
                >
                  <option value="all">Todos os locais</option>
                  <option value="__none__">Sem sala (precisa definir)</option>
                  {allAvailableLocationTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'infantil', 'fund1', 'fund2'] as const).map((key) => {
                const count =
                  key === 'all'
                    ? teachers.length
                    : teachers.filter((t) => teacherActsInSegment(t, key)).length;
                const isActive = segmentFilter === key;
                const segCfg = key === 'all' ? null : SEGMENTS[key];
                const darkOnBg = segCfg?.accentOnBg === 'text-slate-950';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSegmentFilter(key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      isActive
                        ? segCfg
                          ? `${segCfg.accentBg} ${segCfg.accentOnBg}`
                          : 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {segCfg && !isActive && (
                      <span className={`h-2 w-2 rounded-full shrink-0 ${segCfg.accentBg}`} />
                    )}
                    <span>{key === 'all' ? 'Todos' : segCfg!.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold leading-tight ${
                        isActive
                          ? darkOnBg
                            ? 'bg-slate-950/15 text-slate-950'
                            : 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {filteredTeachers.map((t) => {
              const tOverlaps = teacherOverlapsMap.get(t.id) ?? [];
              const tRoomConflicts = allRoomConflicts.filter(
                (rc) => rc.teacherA.id === t.id || rc.teacherB.id === t.id
              );
              const tSlots = countTotalSlots(t.availability, t.segments);
              const modifiedByAdmin = isTeacherModifiedByAdmin(t);
              const isEditingTags = editingTagsTeacherId === t.id;
              const isEditingGroups = editingGroupsTeacherId === t.id;
              const tLocations = t.locations ?? [];
              const tGroups = t.groups ?? [];
              const primaryLocTheme =
                tLocations.length > 0
                  ? getLocationColorTheme(tLocations[0], allAvailableLocationTags)
                  : null;

              return (
                <div
                  key={t.id}
                  className={`rounded-2xl border bg-white p-4 sm:p-5 shadow-2xs space-y-3 ${
                    tRoomConflicts.length > 0
                      ? 'border-rose-300'
                      : tOverlaps.length > 0
                        ? 'border-amber-300'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          onMouseEnter={(e) => showTeacherLocationTip(t, e)}
                          onMouseLeave={hideTeacherLocationTip}
                          className={`inline-flex items-center gap-1.5 text-sm sm:text-base font-bold rounded-lg border px-2.5 py-0.5 cursor-default ${
                            primaryLocTheme
                              ? primaryLocTheme.badge
                              : 'border-transparent bg-transparent px-0 text-slate-900'
                          }`}
                        >
                          {primaryLocTheme && (
                            <span
                              className={`h-2.5 w-2.5 rounded-full shrink-0 ${primaryLocTheme.dot}`}
                            />
                          )}
                          <span>{t.name}</span>
                        </h3>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            getSubjectColorTheme(t.subjects).badge
                          }`}
                        >
                          {t.subjects}
                        </span>
                        {modifiedByAdmin && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                            Ajustado pela coordenação
                          </span>
                        )}
                        {tRoomConflicts.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            {tRoomConflicts.length}{' '}
                            {tRoomConflicts.length === 1
                              ? 'conflito de sala'
                              : 'conflitos de sala'}
                          </span>
                        )}
                        {tOverlaps.length > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            {tOverlaps.length}{' '}
                            {tOverlaps.length === 1
                              ? 'sobreposição de horário'
                              : 'sobreposições de horário'}
                          </span>
                        )}
                      </div>

                      {/* Tags de Local de Aula e Grupos do professor */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tLocations.length > 0 ? (
                          tLocations.map((loc) => (
                            <span
                              key={loc}
                              className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold ${getLocationTagClasses(loc, allAvailableLocationTags)}`}
                            >
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span>{loc}</span>
                              <button
                                type="button"
                                title={`Excluir local "${loc}" de ${t.name}`}
                                onClick={() =>
                                  handleChangeTeacherLocations(
                                    t,
                                    tLocations.filter(
                                      (item) => item.toLowerCase() !== loc.toLowerCase()
                                    )
                                  )
                                }
                                className="ml-0.5 rounded-full p-0.5 hover:bg-black/15 transition cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <MapPin className="h-3 w-3" />
                            Nenhum local de aula atribuído
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagsTeacherId(isEditingTags ? null : t.id);
                            if (!isEditingTags) setEditingGroupsTeacherId(null);
                          }}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                            isEditingTags
                              ? 'border-indigo-400 bg-indigo-100 text-indigo-900'
                              : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          {isEditingTags ? 'Fechar locais' : 'Adicionar local'}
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
                                title={`Modificar Agrupada / Grupo "${grp}" de ${t.name}`}
                                onClick={() => {
                                  setEditingGroupTag(grp);
                                  setEditingGroupsTeacherId(t.id);
                                  setEditingTagsTeacherId(null);
                                }}
                                className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                              >
                                <Tag className="h-2.5 w-2.5 shrink-0 opacity-75" />
                                <span>{grp}</span>
                              </button>
                              <button
                                type="button"
                                title={`Remover grupo "${grp}" de ${t.name}`}
                                onClick={() =>
                                  handleChangeTeacherGroups(
                                    t,
                                    tGroups.filter(
                                      (item) => item.toLowerCase() !== grp.toLowerCase()
                                    )
                                  )
                                }
                                className="ml-0.5 rounded p-0.5 hover:bg-white/20 transition cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Tag className="h-3 w-3" />
                            Sem grupo
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditingGroups) {
                              setEditingGroupsTeacherId(null);
                              setEditingGroupTag(null);
                            } else {
                              setEditingGroupTag(null);
                              setEditingGroupsTeacherId(t.id);
                              setEditingTagsTeacherId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                            isEditingGroups
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          {isEditingGroups ? 'Fechar grupos' : 'Editar Agrupada / Grupo'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {t.segments.map((s) => (
                          <span
                            key={s}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${SEGMENTS[s].badgeClasses}`}
                          >
                            {SEGMENTS[s].name}
                          </span>
                        ))}
                        <span>• {tSlots} horários marcados</span>
                        {t.contact && <span>• {t.contact}</span>}
                        <span>
                          • Atualizado em{' '}
                          {new Date(t.updatedAt).toLocaleDateString('pt-BR')}
                        </span>
                      </div>

                      {t.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 mt-1">
                          <FileText className="inline h-3.5 w-3.5 mr-1 text-slate-400" />
                          {t.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedViewTeacherId(t.id);
                          setActiveTab('by_teacher');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                      >
                        <User className="h-3.5 w-3.5" />
                        Ver horários
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTagsTeacherId(isEditingTags ? null : t.id);
                          if (!isEditingTags) {
                            setEditingGroupsTeacherId(null);
                            setEditingGroupTag(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          isEditingTags
                            ? 'border-indigo-400 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {isEditingTags ? 'Fechar locais' : 'Local de aula'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingGroups) {
                            setEditingGroupsTeacherId(null);
                            setEditingGroupTag(null);
                          } else {
                            setEditingGroupTag(null);
                            setEditingGroupsTeacherId(t.id);
                            setEditingTagsTeacherId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          isEditingGroups
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Tag className="h-3.5 w-3.5" />
                        {isEditingGroups ? 'Fechar grupos' : 'Agrupada / Grupo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setManageTeacherId(t.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-2xs"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Movimentar / Gerenciar grade
                      </button>
                      {modifiedByAdmin && (
                        <button
                          type="button"
                          onClick={() => handleResetTeacher(t)}
                          title="Restaura os horários exatamente para a versão enviada pelo professor"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Resetar original
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditTeacher(t)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Dados
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(t)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    </div>
                  </div>

                  {/* Seletor inline de tags de local de aula */}
                  {isEditingTags && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2">
                      <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                        Escolha o(s) local(is) de aula de {t.name} ou crie uma nova tag:
                      </div>
                      <LocationTagPicker
                        selectedTags={tLocations}
                        availableTags={allAvailableLocationTags}
                        onChangeTags={(next) => handleChangeTeacherLocations(t, next)}
                        onCreateTag={handleCreateLocationTag}
                        onRenameCatalogTag={handleRenameLocationTag}
                        onDeleteCatalogTag={handleRemoveLocationTag}
                      />
                    </div>
                  )}

                  {/* Seletor inline de grupos do professor */}
                  {isEditingGroups && (
                    <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-2">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-indigo-600" />
                        Agrupada e Grupo(s) de {t.name} (exibido automaticamente nas grades):
                      </div>
                      <TeacherGroupPicker
                        selectedGroups={tGroups}
                        availableSiglas={allAvailableGroupSiglas}
                        availableAgrupadas={agrupadaGrupoOptions.agrupadas}
                        availableGrupos={agrupadaGrupoOptions.grupos}
                        focusTag={editingGroupTag}
                        onChangeGroups={(next) => handleChangeTeacherGroups(t, next)}
                        onCreateSigla={handleCreateGroupSigla}
                        onRenameCatalogSigla={handleRenameGroupSigla}
                        onDeleteCatalogSigla={handleRemoveGroupSigla}
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {filteredTeachers.length === 0 && teachers.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Nenhum professor encontrado com os filtros selecionados.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 3: EXPORTAÇÃO, BACKUP, NUVEM & SENHA */}
      {activeTab === 'exports' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Exportações, Importação Excel e Backup */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Upload className="h-5 w-5 text-indigo-600" />
                Importar Grupo de Planilhas Excel
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Envie <strong>um grupo de planilhas (.xlsx, .xls ou .csv) ou uma pasta inteira de uma vez</strong>{' '}
                com a grade de aulas dos professores. No{' '}
                <strong>modelo padrão em grade</strong>, marque com <strong>X</strong> apenas
                os horários em que o professor <strong>dá aula</strong> (também aceita lista
                ou matriz consolidada).
              </p>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setExcelDropActive(true);
                }}
                onDragLeave={() => setExcelDropActive(false)}
                onDrop={handleExcelDrop}
                className={`rounded-xl border-2 border-dashed p-4 text-center transition ${
                  excelDropActive
                    ? 'border-indigo-500 bg-indigo-50/90'
                    : 'border-slate-300 bg-slate-50/70 hover:border-indigo-300'
                }`}
              >
                <Upload className="mx-auto h-6 w-6 text-indigo-500" />
                <div className="mt-1.5 text-xs font-semibold text-slate-800">
                  Arraste e solte aqui várias planilhas ou uma pasta inteira
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Formatos aceitos: .xlsx, .xls e .csv (arquivos temporários ~$ são ignorados)
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Selecionar várias planilhas
                  </button>
                  <button
                    type="button"
                    onClick={() => excelFolderInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                  >
                    <FolderUp className="h-3.5 w-3.5" />
                    Selecionar pasta inteira
                  </button>
                  <button
                    type="button"
                    onClick={downloadExcelTemplate}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Baixar Modelo (.xlsx)
                  </button>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
                Exportação e Backup
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Gere relatórios completos para o Excel ou compartilhe os dados entre
                computadores usando backup JSON.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => exportExcelByGrid(teachers)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
                >
                  <CalendarDays className="h-4 w-4" />
                  Excel por Grade (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => exportExcelByTeacher(teachers)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer"
                >
                  <User className="h-4 w-4" />
                  Excel por Professor (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => exportExcelByLocation(teachers, allAvailableLocationTags)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 transition cursor-pointer"
                >
                  <MapPin className="h-4 w-4" />
                  Excel por Local (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => exportToExcel(teachers)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 transition cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Excel Completo (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => exportToCsv(teachers)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  Baixar CSV (Excel BR)
                </button>
                <button
                  type="button"
                  onClick={() => exportToJsonBackup(teachers)}
                  disabled={teachers.length === 0}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
                >
                  <Database className="h-4 w-4" />
                  Exportar Backup JSON
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="sm:col-span-2 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  Importar Backup JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              <div className="border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Inserir 3 professores de demonstração
                </button>
              </div>
            </div>
          </div>

          {/* Status Nuvem + Senha */}
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                {isFirebaseConfigured ? (
                  <Cloud className="h-5 w-5 text-emerald-600" />
                ) : (
                  <CloudOff className="h-5 w-5 text-amber-600" />
                )}
                Armazenamento:{' '}
                {isFirebaseConfigured ? 'Firebase Firestore (Nuvem)' : 'Local (Navegador)'}
              </h2>

              {isFirebaseConfigured ? (
                <div className="space-y-3">
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    Conectado ao Firebase Firestore! Todos os professores e alterações
                    feitas no painel são salvos automaticamente na nuvem e sincronizados
                    entre navegadores e contas em tempo real.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleSyncLocalBackupToCloud()}
                    disabled={syncingLocalToCloud}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 transition cursor-pointer"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    {syncingLocalToCloud
                      ? 'Enviando dados locais...'
                      : unsyncedLocalSummary.unsyncedTeachers.length > 0
                        ? `Enviar ${unsyncedLocalSummary.unsyncedTeachers.length} cadastro(s) locais para a Nuvem`
                        : 'Reenviar dados locais deste navegador para a Nuvem'}
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-600 space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                  <p>
                    No momento os dados estão sendo salvos no{' '}
                    <strong>navegador local</strong> (ideal para testes e uso interno).
                  </p>
                  <p>
                    Para ativar a nuvem e compartilhar o link com todos os professores pela
                    internet, copie o arquivo{' '}
                    <code className="rounded bg-white px-1 py-0.5 font-mono text-indigo-700">
                      .env.example
                    </code>{' '}
                    para{' '}
                    <code className="rounded bg-white px-1 py-0.5 font-mono text-indigo-700">
                      .env
                    </code>{' '}
                    e preencha as chaves do seu projeto Firebase.
                  </p>
                </div>
              )}
            </div>

            <form
              onSubmit={handleChangePassword}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-3"
            >
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                Alterar senha da coordenação
              </h2>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nova senha (mín. 4 caracteres)"
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  Salvar senha
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Para definir a senha padrão em produção para todos os dispositivos, configure{' '}
                <code>VITE_ADMIN_PASSWORD</code> no arquivo <code>.env</code>.
              </p>
            </form>

            {/* Gerenciar catálogo de Tags de Local de Aula */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Tag className="h-4 w-4 text-indigo-600" />
                Tags de Local de Aula
              </h2>
              <p className="text-xs text-slate-500">
                Locais pré-cadastrados da escola e tags personalizadas criadas pela
                coordenação. Clique no lápis para editar o nome de qualquer local.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {allAvailableLocationTags.map((tag) => {
                  const theme = getLocationColorTheme(tag, allAvailableLocationTags);
                  if (editingCatalogLoc === `card:${tag}`) {
                    return (
                      <form
                        key={tag}
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const clean = editingCatalogLocName
                            .trim()
                            .replace(/\s+/g, ' ');
                          if (!clean || renamingCatalogBusy) return;
                          setRenamingCatalogBusy(true);
                          try {
                            await handleRenameLocationTag(tag, clean);
                            setEditingCatalogLoc(null);
                          } finally {
                            setRenamingCatalogBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-400 bg-white px-2.5 py-0.5 shadow-xs"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingCatalogLocName}
                          onChange={(e) => setEditingCatalogLocName(e.target.value)}
                          aria-label={`Novo nome para ${tag}`}
                          className="w-32 text-[11px] font-semibold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!editingCatalogLocName.trim() || renamingCatalogBusy}
                          title="Salvar novo nome"
                          className="rounded-full bg-indigo-600 p-0.5 text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCatalogLoc(null)}
                          title="Cancelar"
                          className="rounded-full p-0.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    );
                  }
                  return (
                    <span
                      key={tag}
                      className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-1 text-[11px] font-semibold ${theme.badge}`}
                    >
                      <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`} />
                      <span>{tag}</span>
                      <button
                        type="button"
                        title={`Editar nome de "${tag}"`}
                        onClick={() => {
                          setEditingCatalogLoc(`card:${tag}`);
                          setEditingCatalogLocName(tag);
                        }}
                        className="ml-0.5 rounded-full p-0.5 opacity-65 hover:opacity-100 hover:bg-white/80 hover:text-indigo-800 cursor-pointer"
                      >
                        <Edit3 className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        title={`Excluir local "${tag}" do catálogo`}
                        onClick={() => handleRemoveLocationTag(tag)}
                        className="rounded-full p-0.5 opacity-65 hover:opacity-100 hover:bg-rose-200/70 hover:text-rose-900 cursor-pointer"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
              {DEFAULT_LOCATION_TAGS.some(
                (defTag) =>
                  !allAvailableLocationTags.some(
                    (t) => t.toLowerCase() === defTag.toLowerCase()
                  )
              ) && (
                <div>
                  <button
                    type="button"
                    onClick={handleRestoreDefaultLocationTags}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    Restaurar locais padrão
                  </button>
                </div>
              )}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newGlobalTag.trim()) return;
                  await handleCreateLocationTag(newGlobalTag);
                  setNewGlobalTag('');
                }}
                className="flex gap-2 pt-1"
              >
                <input
                  type="text"
                  value={newGlobalTag}
                  onChange={(e) => setNewGlobalTag(e.target.value)}
                  placeholder="Adicionar novo local (ex.: Laboratório, Sala 3)..."
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <button
                  type="submit"
                  disabled={!newGlobalTag.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar local
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GERENCIAR CÉLULA DA GRADE CONSOLIDADA (MOVER / ADICIONAR / EXCLUIR / RESETAR) */}
      {selectedCellData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setSelectedCellRef(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${SEGMENTS[selectedCellData.segment].badgeClasses}`}
                  >
                    {SEGMENTS[selectedCellData.segment].name}
                  </span>
                  {selectedCellData.locationKeysFilter &&
                  selectedCellData.locationKeysFilter.length > 0 ? (
                    selectedCellData.locationKeysFilter.map((lk) => (
                      <span
                        key={lk}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          lk === '__unassigned__' || lk === '__none__'
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-violet-200 bg-violet-50 text-violet-900'
                        }`}
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        {lk === '__unassigned__' || lk === '__none__'
                          ? 'Sem sala (precisa definir)'
                          : lk}
                      </span>
                    ))
                  ) : (
                    selectedCellData.locationKeyFilter && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          selectedCellData.locationKeyFilter === '__unassigned__' ||
                          selectedCellData.locationKeyFilter === '__none__'
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        {selectedCellData.locationKeyFilter === '__unassigned__' ||
                        selectedCellData.locationKeyFilter === '__none__'
                          ? 'Sem sala (precisa definir)'
                          : selectedCellData.locationKeyFilter}
                      </span>
                    )
                  )}
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {getDayLabel(selectedCellData.day)} • {selectedCellData.slot.label}
                </h3>
                {selectedCellData.slot.note && (
                  <p className="text-xs text-indigo-700 font-medium">
                    {selectedCellData.slot.note}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                {selectedCellData.availableTeachers.some((t) =>
                  Boolean(
                    getSlotGroup(
                      t,
                      selectedCellData.segment,
                      selectedCellData.day,
                      selectedCellData.slot.id
                    ).trim()
                  )
                ) && (
                  <button
                    type="button"
                    onClick={handleClearCellAllGroups}
                    title="Retirar todas as agrupadas e grupos de todos os professores exibidos nesta célula"
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    <span>Retirar grupos/agrupadas desta célula</span>
                  </button>
                )}
                {selectedCellData.isFocusedSingleTeacher &&
                  selectedCellData.cellTeachers.length >
                    selectedCellData.availableTeachers.length && (
                    <button
                      type="button"
                      onClick={() => {
                        setCellMoveTeacherId(null);
                        setCellSiglaTeacherId(null);
                        setCellSlotLocTeacherId(null);
                        setSelectedCellRef((prev) =>
                          prev ? { ...prev, focusTeacherId: undefined } : null
                        );
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                    >
                      Ver toda a célula ({selectedCellData.cellTeachers.length})
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setSelectedCellRef(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {/* Alerta apenas de conflito envolvendo esta célula */}
              {(() => {
                const visibleIds = new Set(
                  selectedCellData.availableTeachers.map((t) => t.id)
                );
                const cellRoomConflicts = getCellRoomConflicts(
                  allRoomConflicts,
                  selectedCellData.segment,
                  selectedCellData.day,
                  selectedCellData.slot.id
                ).filter(
                  (rc) =>
                    (visibleIds.has(rc.teacherA.id) ||
                      visibleIds.has(rc.teacherB.id)) &&
                    (selectedCellData.locationKeysFilter &&
                    selectedCellData.locationKeysFilter.length > 0
                      ? selectedCellData.locationKeysFilter.some(
                          (lk) =>
                            lk !== '__unassigned__' &&
                            lk !== '__none__' &&
                            rc.location.toLowerCase() === lk.toLowerCase()
                        )
                      : !selectedCellData.locationKeyFilter ||
                        selectedCellData.locationKeyFilter === '__unassigned__' ||
                        selectedCellData.locationKeyFilter === '__none__' ||
                        rc.location.toLowerCase() ===
                          selectedCellData.locationKeyFilter.toLowerCase())
                );
                if (cellRoomConflicts.length === 0) return null;
                return (
                  <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      Conflito de mesma sala nesta célula:
                    </div>
                    {cellRoomConflicts.map((rc, idx) => (
                      <div key={`${rc.location}-${rc.teacherA.id}-${rc.teacherB.id}-${idx}`} className="pl-5 text-[11px]">
                        <strong>{rc.location}:</strong> {rc.teacherA.name} (
                        {SEGMENTS[rc.segmentA].shortName} {rc.slotA.label}) ×{' '}
                        {rc.teacherB.name} ({SEGMENTS[rc.segmentB].shortName}{' '}
                        {rc.slotB.label})
                      </div>
                    ))}
                  </div>
                );
              })()}

              {selectedCellData.availableTeachers.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-5">
                  {selectedCellData.isFocusedSingleTeacher
                    ? 'Esta aula não está mais alocada nesta célula.'
                    : 'Nenhum professor alocado nesta célula. Use o seletor abaixo para adicionar.'}
                </p>
              ) : (
                selectedCellData.availableTeachers.map((t) => {
                  const origAv = getOriginalAvailability(t);
                  const offeredThisSlot = (
                    origAv[selectedCellData.segment]?.[selectedCellData.day] ?? []
                  ).includes(selectedCellData.slot.id);
                  const modified = isTeacherModifiedByAdmin(t);
                  const isMovingThis = cellMoveTeacherId === t.id;
                  const isEditingSiglaThis = cellSiglaTeacherId === t.id;
                  const isEditingSlotLocThis = cellSlotLocTeacherId === t.id;
                  const tLocations = (t.locations ?? []).filter(
                    (l) => l.trim() && !isNoRoomLocation(l)
                  );
                  const effectiveSlotLocs = getEffectiveSlotLocations(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const explicitSlotLoc = getExplicitSlotLocation(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const explicitNoRoom = isSlotExplicitlyWithoutRoom(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const isCellNoRoom = effectiveSlotLocs.length === 0;
                  const tGroups = (t.groups ?? []).filter(
                    (g) => g.trim() && !isNoGroupTag(g)
                  );
                  const explicitSlotGroup = getExplicitSlotGroup(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const explicitNoGroup = isSlotExplicitlyWithoutGroup(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const slotGroup = getSlotGroup(
                    t,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );

                  const tOverlaps = getCellOverlaps(
                    teacherOverlapsMap.get(t.id) ?? [],
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );
                  const tRoomConflicts = getTeacherRoomConflictsForCell(
                    allRoomConflicts,
                    t.id,
                    selectedCellData.segment,
                    selectedCellData.day,
                    selectedCellData.slot.id
                  );

                  // Opções de destino para mover este professor dentro do segmento
                  const segSlots = SEGMENTS[selectedCellData.segment].slots;
                  const offeredDestinations: Array<{ value: string; label: string }> = [];
                  const otherDestinations: Array<{ value: string; label: string }> = [];

                  if (isMovingThis) {
                    for (const d of DAYS) {
                      for (const s of segSlots) {
                        if (!isSlotAllowedOnDay(s, d.key)) continue;
                        if (d.key === selectedCellData.day && s.id === selectedCellData.slot.id)
                          continue;
                        const alreadyHere = (
                          t.availability[selectedCellData.segment]?.[d.key] ?? []
                        ).includes(s.id);
                        if (alreadyHere) continue;

                        const entry = {
                          value: `${d.key}|${s.id}`,
                          label: `${d.label} • ${s.label}${s.note ? ` (${s.note})` : ''}`,
                        };
                        if (
                          (origAv[selectedCellData.segment]?.[d.key] ?? []).includes(s.id)
                        ) {
                          offeredDestinations.push(entry);
                        } else {
                          otherDestinations.push(entry);
                        }
                      }
                    }
                  }

                  const primaryLocTheme =
                    effectiveSlotLocs.length > 0
                      ? getLocationColorTheme(
                          effectiveSlotLocs[0],
                          allAvailableLocationTags
                        )
                      : null;

                  return (
                    <div
                      key={t.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 ${
                        tRoomConflicts.length > 0
                          ? 'border-rose-300 bg-rose-50/20'
                          : tOverlaps.length > 0
                            ? 'border-amber-300 bg-amber-50/20'
                            : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            onMouseEnter={(e) =>
                              showTeacherLocationTip(t, e, slotGroup, {
                                segment: selectedCellData.segment,
                                day: selectedCellData.day,
                                slotId: selectedCellData.slot.id,
                              })
                            }
                            onMouseLeave={hideTeacherLocationTip}
                            className={`inline-flex items-center gap-1.5 font-bold text-sm rounded-lg border px-2 py-0.5 cursor-default ${
                              primaryLocTheme
                                ? primaryLocTheme.badge
                                : 'border-transparent bg-transparent px-0 text-slate-900'
                            }`}
                          >
                            {primaryLocTheme && (
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${primaryLocTheme.dot}`}
                              />
                            )}
                            {t.name}
                          </span>
                          {slotGroup && <GroupTagBadge value={slotGroup} size="sm" />}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                              getSubjectColorTheme(t.subjects).badge
                            }`}
                          >
                            {t.subjects}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              isCellNoRoom
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : primaryLocTheme
                                  ? primaryLocTheme.badge
                                  : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {isCellNoRoom ? (
                              <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                            ) : (
                              <MapPin className="h-3 w-3 shrink-0" />
                            )}
                            {effectiveSlotLocs.length > 0
                              ? effectiveSlotLocs.join(', ')
                              : 'Sem sala (precisa ter uma)'}
                          </span>
                          {!offeredThisSlot && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                              Adicionado pela coord.
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            hideTeacherLocationTip();
                            setSelectedCellRef(null);
                            setManageTeacherId(t.id);
                          }}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                        >
                          Abrir grade completa →
                        </button>
                      </div>
                      {isCellNoRoom && (
                        <div className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-dashed border-amber-300 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Professor disponível neste horário, mas está{' '}
                            <strong>sem sala</strong> (não ocupa nenhum local — precisa definir uma sala abaixo).
                          </span>
                        </div>
                      )}
                      {tRoomConflicts.length > 0 && (
                        <div className="text-[11px] font-medium text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                            <span>Mesma sala ocupada por outro professor neste horário:</span>
                          </div>
                          {tRoomConflicts.map((rc, idx) => (
                            <div key={`${rc.location}-${rc.otherTeacher.id}-${idx}`} className="pl-5">
                              <strong>{rc.location}:</strong> {rc.otherTeacher.name} (
                              {SEGMENTS[rc.otherSegment].shortName} {rc.otherSlot.label})
                            </div>
                          ))}
                        </div>
                      )}
                      {tOverlaps.length > 0 && (
                        <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Professor sobreposto no mesmo horário:{' '}
                            {tOverlaps
                              .map((c) => {
                                const otherSeg =
                                  c.segmentA === selectedCellData.segment &&
                                  c.slotA.id === selectedCellData.slot.id
                                    ? `${SEGMENTS[c.segmentB].shortName} ${c.slotB.label}`
                                    : `${SEGMENTS[c.segmentA].shortName} ${c.slotA.label}`;
                                return otherSeg;
                              })
                              .join(', ')}
                          </span>
                        </div>
                      )}

                      {/* Ações da coordenação nesta célula */}
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setCellSiglaTeacherId(isEditingSiglaThis ? null : t.id);
                            if (!isEditingSiglaThis) {
                              setCellSlotLocTeacherId(null);
                              setCellMoveTeacherId(null);
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            isEditingSiglaThis || explicitSlotGroup
                              ? 'border-indigo-700 bg-indigo-700 text-white'
                              : slotGroup
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Tag className="h-3 w-3" />
                          {slotGroup
                            ? `Grupo desta aula: ${slotGroup}`
                            : 'Definir Agrupada / Grupo'}
                        </button>
                        <div
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                            isCellNoRoom
                              ? 'border-amber-400 bg-amber-50 text-amber-950'
                              : explicitSlotLoc
                                ? 'border-emerald-700 bg-emerald-700 text-white'
                                : 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                          }`}
                          title="Escolha a sala específica deste professor apenas para esta célula"
                        >
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>Sala:</span>
                          <select
                            aria-label={`Sala de ${t.name} neste horário`}
                            value={explicitNoRoom ? NO_ROOM_SLOT_VALUE : explicitSlotLoc}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__new__') {
                                setCellSiglaTeacherId(null);
                                setCellMoveTeacherId(null);
                                setCellSlotLocTeacherId(t.id);
                                return;
                              }
                              void handleSetCellTeacherLocation(t, val);
                            }}
                            className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer focus:outline-none ${
                              isCellNoRoom
                                ? 'border-amber-400 bg-white text-amber-950'
                                : explicitSlotLoc
                                  ? 'border-emerald-500 bg-white text-emerald-950'
                                  : 'border-emerald-200 bg-white text-slate-800'
                            }`}
                          >
                            <option value="">
                              {tLocations.length > 0
                                ? `Padrão (${tLocations.join(', ')})`
                                : 'Sem local / Sem sala (definir)'}
                            </option>
                            <option value={NO_ROOM_SLOT_VALUE}>
                              Sem local (não ocupa sala)
                            </option>
                            {allAvailableLocationTags.map((tag) => (
                              <option key={tag} value={tag}>
                                {tag}
                              </option>
                            ))}
                            {explicitSlotLoc &&
                              !allAvailableLocationTags.some(
                                (tag) => tag.toLowerCase() === explicitSlotLoc.toLowerCase()
                              ) && (
                                <option value={explicitSlotLoc}>{explicitSlotLoc}</option>
                              )}
                            <option value="__new__">+ Criar outra sala...</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCellSlotLocTeacherId(isEditingSlotLocThis ? null : t.id);
                            if (!isEditingSlotLocThis) {
                              setCellSiglaTeacherId(null);
                              setCellMoveTeacherId(null);
                            }
                          }}
                          title="Mais opções de sala específica para esta célula"
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            isEditingSlotLocThis
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {isEditingSlotLocThis ? 'Fechar salas' : 'Opções'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isMovingThis) {
                              setCellMoveTeacherId(null);
                              setCellMoveTarget('');
                            } else {
                              setCellMoveTeacherId(t.id);
                              setCellSiglaTeacherId(null);
                              setCellSlotLocTeacherId(null);
                              setCellMoveTarget('');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          {isMovingThis ? 'Cancelar' : 'Mover horário'}
                        </button>
                        <button
                          type="button"
                          title="Remove apenas da grade atual (mantém na oferta original para poder resetar)"
                          onClick={() => handleCellRemoveTeacher(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          Remover da grade
                        </button>
                        <button
                          type="button"
                          title="Exclui definitivamente da grade e da disponibilidade original do professor (não volta ao resetar)"
                          onClick={() => handleCellPermanentDeleteTeacher(t)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-600 hover:text-white transition cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          Excluir definitivamente
                        </button>
                        {modified && (
                          <button
                            type="button"
                            onClick={() => handleResetTeacher(t)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Resetar original
                          </button>
                        )}
                      </div>

                      {/* Painel inline de sigla do grupo apenas desta aula */}
                      {isEditingSiglaThis && (
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                          <div className="text-[11px] font-bold text-slate-800">
                            Agrupada / Grupo apenas desta aula de {t.name}
                            {tGroups.length > 0 && (
                              <span className="font-normal text-slate-500">
                                {' '}
                                (padrão do professor: {tGroups.join(', ')})
                              </span>
                            )}
                          </div>
                          <GroupSiglaPicker
                            selectedSigla={slotGroup}
                            availableSiglas={allAvailableGroupSiglas}
                            availableAgrupadas={agrupadaGrupoOptions.agrupadas}
                            availableGrupos={agrupadaGrupoOptions.grupos}
                            allowMultiple={isPhysicalEducationTeacher(t)}
                            isExplicitOverride={Boolean(explicitSlotGroup)}
                            isExplicitNoGroup={explicitNoGroup}
                            hasTeacherDefaultGroup={tGroups.length > 0}
                            teacherDefaultLabel={tGroups.join(', ')}
                            onSelectSigla={(sigla) =>
                              handleSetCellTeacherGroupSigla(t, sigla)
                            }
                            onRenameCatalogSigla={handleRenameGroupSigla}
                            onDeleteCatalogSigla={handleRemoveGroupSigla}
                            compact
                          />
                        </div>
                      )}

                      {/* Painel inline de sala/local específico apenas deste horário */}
                      {isEditingSlotLocThis && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                          <div className="text-[11px] font-bold text-emerald-950">
                            Local/sala específica apenas para este horário de {t.name}
                            {tLocations.length > 0 && (
                              <span className="font-normal text-slate-600">
                                {' '}
                                (padrão do professor: {tLocations.join(', ')})
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSetCellTeacherLocation(t, '')}
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                !explicitSlotLoc && !explicitNoRoom
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              Usar padrão do professor
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSetCellTeacherLocation(t, NO_ROOM_SLOT_VALUE)
                              }
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                explicitNoRoom || isCellNoRoom
                                  ? 'border-amber-500 bg-amber-100 text-amber-950 ring-2 ring-amber-400/50'
                                  : 'border-dashed border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                              }`}
                            >
                              Sem local (não ocupa sala)
                            </button>
                            {allAvailableLocationTags.map((tag) => {
                              const active =
                                explicitSlotLoc.toLowerCase() === tag.toLowerCase();
                              const theme = getLocationColorTheme(
                                tag,
                                allAvailableLocationTags
                              );
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => handleSetCellTeacherLocation(t, tag)}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                    active
                                      ? `${theme.badge} ring-2 ring-emerald-700/40 shadow-2xs`
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  <span
                                    className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`}
                                  />
                                  {tag}
                                </button>
                              );
                            })}
                          </div>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!newCellSlotLocation.trim()) return;
                              await handleSetCellTeacherLocation(
                                t,
                                newCellSlotLocation
                              );
                              setNewCellSlotLocation('');
                            }}
                            className="flex gap-1.5 max-w-sm pt-1"
                          >
                            <input
                              type="text"
                              value={newCellSlotLocation}
                              onChange={(e) => setNewCellSlotLocation(e.target.value)}
                              placeholder="Outro local para este horário..."
                              className="flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs focus:border-emerald-500 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!newCellSlotLocation.trim()}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              Definir
                            </button>
                          </form>
                        </div>
                      )}

                      {/* Painel inline para escolher destino da movimentação */}
                      {isMovingThis && (
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2">
                          <label className="block text-[11px] font-semibold text-indigo-900">
                            Mover para qual dia/horário?
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <select
                              value={cellMoveTarget}
                              onChange={(e) => setCellMoveTarget(e.target.value)}
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                            >
                              <option value="">Selecione o novo horário...</option>
                              {offeredDestinations.length > 0 && (
                                <optgroup label="✓ Dentro da disponibilidade oferecida pelo professor">
                                  {offeredDestinations.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {otherDestinations.length > 0 && (
                                <optgroup label="Outros horários da grade (fora da oferta original)">
                                  {otherDestinations.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                            <button
                              type="button"
                              disabled={!cellMoveTarget}
                              onClick={() => handleCellMoveConfirm(t)}
                              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                            >
                              Confirmar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Rodapé do modal da célula: adicionar professor neste horário (apenas ao abrir a célula inteira) */}
            {!selectedCellData.isFocusedSingleTeacher &&
              (() => {
              const currentIds = new Set(
                selectedCellData.cellTeachers.map((t) => t.id)
              );
              const candidates = teachers.filter((t) => !currentIds.has(t.id));
              const offeredHere = candidates.filter((t) =>
                (
                  getOriginalAvailability(t)[selectedCellData.segment]?.[
                    selectedCellData.day
                  ] ?? []
                ).includes(selectedCellData.slot.id)
              );
              const otherTeachers = candidates.filter(
                (t) => !offeredHere.some((o) => o.id === t.id)
              );

              if (candidates.length === 0) return null;

              return (
                <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Adicionar professor nesta célula
                    </label>
                    {(selectedCellRef?.preferredLocation || cellAddLocation) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                        <MapPin className="h-3 w-3" />
                        Sala selecionada:{' '}
                        {(cellAddLocation || selectedCellRef?.preferredLocation) ===
                        NO_ROOM_SLOT_VALUE
                          ? 'Sem local (não ocupa sala)'
                          : cellAddLocation || selectedCellRef?.preferredLocation}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={cellAddTeacherId}
                      onChange={(e) => setCellAddTeacherId(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Escolha um professor...</option>
                      {offeredHere.length > 0 && (
                        <optgroup label="✓ Ofereceu este horário originalmente">
                          {offeredHere.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.subjects})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherTeachers.length > 0 && (
                        <optgroup label="Outros professores cadastrados">
                          {otherTeachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.subjects})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <select
                      aria-label="Sala ao adicionar professor"
                      value={cellAddLocation}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__new__') {
                          setCellAddNewRoomName('');
                          setCellAddNewRoomOpen(true);
                          return;
                        }
                        setCellAddNewRoomOpen(false);
                        setCellAddLocation(val);
                      }}
                      className="sm:w-48 rounded-xl border border-emerald-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="">Sala padrão do professor</option>
                      <option value={NO_ROOM_SLOT_VALUE}>
                        Sem local (não ocupa sala)
                      </option>
                      {allAvailableLocationTags.map((tag) => (
                        <option key={tag} value={tag}>
                          Na sala: {tag}
                        </option>
                      ))}
                      {cellAddLocation &&
                        cellAddLocation !== NO_ROOM_SLOT_VALUE &&
                        !allAvailableLocationTags.some(
                          (tag) => tag.toLowerCase() === cellAddLocation.toLowerCase()
                        ) && (
                          <option value={cellAddLocation}>
                            Na sala: {cellAddLocation}
                          </option>
                        )}
                      <option value="__new__">+ Nova sala...</option>
                    </select>
                    <button
                      type="button"
                      disabled={!cellAddTeacherId}
                      onClick={handleCellAddTeacher}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                  {cellAddNewRoomOpen && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const clean = cellAddNewRoomName.trim().replace(/\s+/g, ' ');
                        if (!clean) return;
                        await handleCreateLocationTag(clean);
                        setCellAddLocation(clean);
                        setCellAddNewRoomName('');
                        setCellAddNewRoomOpen(false);
                      }}
                      className="flex flex-wrap items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={cellAddNewRoomName}
                        onChange={(e) => setCellAddNewRoomName(e.target.value)}
                        placeholder="Nome da nova sala (ex.: Sala de Artes, Ateliê)..."
                        className="flex-1 min-w-[180px] rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!cellAddNewRoomName.trim()}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                      >
                        Criar sala
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCellAddNewRoomOpen(false);
                          setCellAddNewRoomName('');
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL: MOVIMENTAR / GERENCIAR GRADE INDIVIDUAL DO PROFESSOR */}
      {manageTeacher && (
        <AdminTeacherScheduleModal
          key={manageTeacher.id}
          teacher={manageTeacher}
          allTeachers={teachers}
          availableLocationTags={allAvailableLocationTags}
          availableGroupSiglas={allAvailableGroupSiglas}
          onCreateLocationTag={handleCreateLocationTag}
          onRenameLocationTag={handleRenameLocationTag}
          onDeleteLocationTag={handleRemoveLocationTag}
          onCreateGroupSigla={handleCreateGroupSigla}
          onRenameGroupSigla={handleRenameGroupSigla}
          onDeleteGroupSigla={handleRemoveGroupSigla}
          onRecordHistory={recordAdminChange}
          onClose={() => setManageTeacherId(null)}
          onEditMetadata={(target) => {
            setManageTeacherId(null);
            onEditTeacher(target);
          }}
          onNotify={showToast}
        />
      )}

      {/* MODAL: IMPORTAÇÃO DE PLANILHAS EXCEL EM LOTE (GRUPO DE ARQUIVOS OU PASTA) */}
      {(excelModalOpen || excelPreview) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={handleCloseExcelModal}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
                  Importar Grupo de Planilhas Excel
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {excelPreview ? (
                    <>
                      <strong>
                        {excelPreview.merged.files.length}{' '}
                        {excelPreview.merged.files.length === 1
                          ? 'planilha na fila'
                          : 'planilhas na fila'}
                      </strong>{' '}
                      • {excelPreview.merged.teachers.length}{' '}
                      {excelPreview.merged.teachers.length === 1
                        ? 'professor consolidado'
                        : 'professores consolidados'}
                    </>
                  ) : (
                    'Envie várias planilhas ou uma pasta inteira de uma só vez'
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={importingExcel || readingExcelFiles}
                onClick={handleCloseExcelModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Área de arrastar e soltar grupo de planilhas ou pasta inteira */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setExcelDropActive(true);
                }}
                onDragLeave={() => setExcelDropActive(false)}
                onDrop={handleExcelDrop}
                className={`rounded-2xl border-2 border-dashed transition text-center ${
                  excelPreview ? 'p-4' : 'p-6'
                } ${
                  excelDropActive
                    ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200'
                    : 'border-slate-300 bg-slate-50/70 hover:border-indigo-300'
                }`}
              >
                <div className="flex flex-col items-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                    {readingExcelFiles ? (
                      <FileSpreadsheet className="h-5 w-5 animate-pulse" />
                    ) : (
                      <Upload className="h-5 w-5" />
                    )}
                  </div>
                  <div className="mt-2 text-xs sm:text-sm font-bold text-slate-800">
                    {readingExcelFiles
                      ? 'Lendo planilhas selecionadas...'
                      : excelPreview
                        ? 'Arraste mais planilhas ou outra pasta para adicionar à fila'
                        : 'Arraste e solte aqui um grupo de planilhas ou uma pasta inteira'}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 max-w-md">
                    Você pode selecionar vários arquivos (<code>Ctrl+A</code> /{' '}
                    <code>Ctrl+Clique</code>), escolher uma pasta completa com todas as
                    planilhas dos professores ou baixar o modelo em grade (marcando{' '}
                    <strong>X</strong> onde o professor dá aula).
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={importingExcel || readingExcelFiles}
                      onClick={() => excelInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer shadow-xs"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {excelPreview
                        ? 'Adicionar várias planilhas'
                        : 'Selecionar várias planilhas'}
                    </button>
                    <button
                      type="button"
                      disabled={importingExcel || readingExcelFiles}
                      onClick={() => excelFolderInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 transition cursor-pointer"
                    >
                      <FolderUp className="h-3.5 w-3.5" />
                      {excelPreview ? 'Adicionar pasta inteira' : 'Selecionar pasta inteira'}
                    </button>
                    <button
                      type="button"
                      disabled={importingExcel}
                      onClick={downloadExcelTemplate}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition cursor-pointer"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Baixar Modelo (.xlsx)
                    </button>
                  </div>
                </div>
              </div>

              {excelPreview && (
                <>
                  {/* Lista de arquivos selecionados na fila */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Planilhas na fila ({excelPreview.merged.files.length}):
                      </span>
                      <button
                        type="button"
                        disabled={importingExcel || readingExcelFiles}
                        onClick={handleClearPreviewQueue}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Limpar fila
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {excelPreview.merged.files.map((f, idx) => (
                        <div
                          key={`${f.fileName}_${idx}`}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                            f.teachersFound > 0
                              ? 'border-slate-200 bg-slate-50/70'
                              : 'border-rose-200 bg-rose-50/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">
                              {f.fileName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {f.formatDetected === 'teacher_grid'
                                ? 'Grade de aulas do professor (X)'
                                : f.formatDetected === 'tabular'
                                  ? 'Formato lista'
                                  : f.formatDetected === 'matrix'
                                    ? 'Formato matriz consolidada'
                                    : 'Sem horários válidos'}{' '}
                              • {f.teachersFound}{' '}
                              {f.teachersFound === 1 ? 'professor' : 'professores'} •{' '}
                              {f.slotsFound} {f.slotsFound === 1 ? 'horário' : 'horários'}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={importingExcel}
                            title="Remover esta planilha da importação"
                            onClick={() => handleRemovePreviewFile(idx)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-rose-600 transition cursor-pointer shrink-0"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {excelPreview.merged.teachers.length === 0 ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-rose-600" />
                        Nenhum horário válido foi encontrado nas planilhas selecionadas.
                      </div>
                      <p>
                        No <strong>modelo em grade</strong>, preencha o campo{' '}
                        <strong>Professor:</strong> no topo da aba{' '}
                        <em>Grade de Aulas</em> e marque com <strong>X</strong> os horários em
                        que o professor <strong>dá aula</strong> (também aceita planilhas em
                        lista <em>Professor, Segmento, Dia, Horário</em> ou matriz
                        consolidada).
                      </p>
                      <button
                        type="button"
                        onClick={downloadExcelTemplate}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Baixar Planilha Modelo (.xlsx)
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Modo de mesclagem se houver professores já cadastrados */}
                      {(() => {
                        const existingNames = new Set(
                          teachers.map((t) =>
                            t.name
                              .trim()
                              .replace(/\s+/g, ' ')
                              .normalize('NFD')
                              .replace(/[\u0300-\u036f]/g, '')
                              .toLowerCase()
                          )
                        );
                        const overlappingCount = excelPreview.merged.teachers.filter((item) =>
                          existingNames.has(
                            item.name
                              .trim()
                              .replace(/\s+/g, ' ')
                              .normalize('NFD')
                              .replace(/[\u0300-\u036f]/g, '')
                              .toLowerCase()
                          )
                        ).length;

                        if (overlappingCount === 0) return null;

                        return (
                          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2 text-xs">
                            <div className="font-bold text-indigo-950">
                              {overlappingCount}{' '}
                              {overlappingCount === 1
                                ? 'professor já está cadastrado no sistema'
                                : 'professores já estão cadastrados no sistema'}
                              . Como deseja importar?
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <label className="flex-1 flex items-start gap-2 rounded-lg border border-indigo-200 bg-white p-2.5 cursor-pointer">
                                <input
                                  type="radio"
                                  name="excelImportMode"
                                  checked={excelImportMode === 'merge'}
                                  onChange={() => setExcelImportMode('merge')}
                                  className="mt-0.5 text-indigo-600"
                                />
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    Mesclar horários
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Mantém os horários já salvos e soma os novos das planilhas.
                                  </div>
                                </div>
                              </label>
                              <label className="flex-1 flex items-start gap-2 rounded-lg border border-indigo-200 bg-white p-2.5 cursor-pointer">
                                <input
                                  type="radio"
                                  name="excelImportMode"
                                  checked={excelImportMode === 'replace_imported'}
                                  onChange={() => setExcelImportMode('replace_imported')}
                                  className="mt-0.5 text-indigo-600"
                                />
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    Substituir horários
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Substitui a grade desses professores pela das planilhas.
                                  </div>
                                </div>
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Lista consolidada dos professores lidos */}
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-slate-700">
                          Professores consolidados ({excelPreview.merged.teachers.length}):
                        </div>
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden max-h-60 overflow-y-auto">
                          {excelPreview.merged.teachers.map((item, idx) => {
                            const normItem = item.name
                              .trim()
                              .replace(/\s+/g, ' ')
                              .normalize('NFD')
                              .replace(/[\u0300-\u036f]/g, '')
                              .toLowerCase();
                            const exists = teachers.some(
                              (t) =>
                                t.name
                                  .trim()
                                  .replace(/\s+/g, ' ')
                                  .normalize('NFD')
                                  .replace(/[\u0300-\u036f]/g, '')
                                  .toLowerCase() === normItem
                            );

                            return (
                              <div
                                key={`${item.name}_${idx}`}
                                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white text-xs"
                              >
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-slate-900">
                                      {item.name}
                                    </span>
                                    <span className="text-slate-500">({item.subjects})</span>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                        exists
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {exists ? 'Já cadastrado' : 'Novo'}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {item.segments.map((s) => (
                                      <span
                                        key={s}
                                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${SEGMENTS[s].badgeClasses}`}
                                      >
                                        {SEGMENTS[s].shortName}
                                      </span>
                                    ))}
                                    {item.locations.map((loc) => (
                                      <span
                                        key={loc}
                                        className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getLocationTagClasses(loc, allAvailableLocationTags)}`}
                                      >
                                        <MapPin className="h-2.5 w-2.5" />
                                        {loc}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                                <span className="font-semibold text-indigo-700">
                                  {item.totalSlots}{' '}
                                  {item.totalSlots === 1 ? 'horário' : 'horários'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Avisos de linhas ignoradas */}
                  {excelPreview.merged.warnings.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1.5">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        {excelPreview.merged.warnings.length}{' '}
                        {excelPreview.merged.warnings.length === 1
                          ? 'aviso encontrado'
                          : 'avisos encontrados'}{' '}
                        (linhas ignoradas):
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5 max-h-32 overflow-y-auto text-[11px]">
                        {excelPreview.merged.warnings.slice(0, 25).map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                        {excelPreview.merged.warnings.length > 25 && (
                          <li className="font-semibold">
                            ...e mais {excelPreview.merged.warnings.length - 25} aviso(s).
                          </li>
                        )}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={importingExcel || readingExcelFiles}
                onClick={handleCloseExcelModal}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  importingExcel ||
                  readingExcelFiles ||
                  !excelPreview ||
                  excelPreview.merged.teachers.length === 0
                }
                onClick={handleConfirmExcelImport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 transition cursor-pointer shadow-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                {importingExcel
                  ? 'Importando...'
                  : excelPreview && excelPreview.merged.teachers.length > 0
                    ? `Confirmar importação (${excelPreview.merged.teachers.length} ${excelPreview.merged.teachers.length === 1 ? 'professor' : 'professores'} • ${excelPreview.merged.files.length} ${excelPreview.merged.files.length === 1 ? 'planilha' : 'planilhas'})`
                    : 'Confirmar importação'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOOLTIP FLUTUANTE INSTANTÂNEO: LOCAL DE AULA E ALERTAS AO PASSAR O MOUSE NO PROFESSOR */}
      {hoveredTeacherTip &&
        (() => {
          const tipTeacher = hoveredTeacherTip.teacher;
          const tipCtx = hoveredTeacherTip.cellContext;
          const tipTeacherOverlapsAll =
            teacherOverlapsMap.get(tipTeacher.id) ?? [];
          const tipRoomConflictsAll = allRoomConflicts.filter(
            (rc) => rc.teacherA.id === tipTeacher.id || rc.teacherB.id === tipTeacher.id
          );

          const cellOverlaps = tipCtx
            ? getCellOverlaps(
                tipTeacherOverlapsAll,
                tipCtx.segment,
                tipCtx.day,
                tipCtx.slotId
              )
            : [];
          const cellRoomConflicts = tipCtx
            ? getTeacherRoomConflictsForCell(
                allRoomConflicts,
                tipTeacher.id,
                tipCtx.segment,
                tipCtx.day,
                tipCtx.slotId
              )
            : [];

          return (
            <div
              style={{
                left: `${hoveredTeacherTip.x}px`,
                top: `${hoveredTeacherTip.y}px`,
              }}
              className={`pointer-events-none fixed z-[70] -translate-x-1/2 no-print ${
                hoveredTeacherTip.placement === 'top' ? '-translate-y-full' : ''
              }`}
            >
              <div className="rounded-xl border border-slate-700 bg-slate-900/95 px-3 py-2 text-white shadow-xl backdrop-blur-xs max-w-[290px]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold leading-tight">
                    {tipTeacher.name}
                  </span>
                </div>
                {(() => {
                  const tipGroupRaw =
                    hoveredTeacherTip.groupSigla ||
                    (tipTeacher.groups ?? []).join(', ');
                  if (!tipGroupRaw) return null;
                  const parts = tipGroupRaw
                    .split(',')
                    .map((s) => parseGroupTagParts(s.trim()))
                    .filter((p) => p.agrupada || p.grupo);
                  const ags = Array.from(
                    new Set(parts.map((p) => p.agrupada).filter(Boolean))
                  );
                  const grps = Array.from(
                    new Set(parts.map((p) => p.grupo).filter(Boolean))
                  );
                  return (
                    <div className="mt-1 space-y-0.5">
                      <GroupTagBadge value={tipGroupRaw} size="sm" />
                      {(ags.length > 0 || grps.length > 0) && (
                        <div className="text-[10px] text-slate-300">
                          {ags.length > 0 && (
                            <span>
                              <strong className="text-slate-100">Agrupada:</strong>{' '}
                              {ags.join(', ')}
                            </span>
                          )}
                          {ags.length > 0 && grps.length > 0 && ' • '}
                          {grps.length > 0 && (
                            <span>
                              <strong className="text-indigo-300">Grupo:</strong>{' '}
                              {grps.join(', ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {tipTeacher.subjects && (
                  <div className="mt-1">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        getSubjectColorTheme(tipTeacher.subjects).badge
                      }`}
                    >
                      {tipTeacher.subjects}
                    </span>
                  </div>
                )}
                <div className="mt-1.5 pt-1.5 border-t border-slate-700/80">
                  {(() => {
                    const tipLocs = tipCtx
                      ? getEffectiveSlotLocations(
                          tipTeacher,
                          tipCtx.segment,
                          tipCtx.day,
                          tipCtx.slotId
                        )
                      : getAllTeacherLocations(tipTeacher);
                    const explicitLoc = tipCtx
                      ? getExplicitSlotLocation(
                          tipTeacher,
                          tipCtx.segment,
                          tipCtx.day,
                          tipCtx.slotId
                        )
                      : '';
                    return (
                      <>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1 mb-1">
                          <MapPin className="h-3 w-3 text-indigo-400 shrink-0" />
                          {explicitLoc
                            ? 'Sala específica neste horário'
                            : tipCtx
                              ? 'Local neste horário'
                              : 'Locais de aula'}
                        </div>
                        {tipLocs.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {tipLocs.map((loc) => {
                              const theme = getLocationColorTheme(
                                loc,
                                allAvailableLocationTags
                              );
                              return (
                                <span
                                  key={loc}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${theme.badge}`}
                                >
                                  <span
                                    className={`h-2 w-2 rounded-full shrink-0 ${theme.dot}`}
                                  />
                                  {loc}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 rounded-md border border-dashed border-amber-400/70 bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                            <AlertTriangle className="h-3 w-3 text-amber-400 shrink-0" />
                            Sem sala (precisa definir — não ocupa local)
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Alertas de conflito de sala e sobreposição do professor */}
                {tipCtx ? (
                  (cellRoomConflicts.length > 0 || cellOverlaps.length > 0) && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-700/80 space-y-1">
                      {cellRoomConflicts.length > 0 && (
                        <div className="rounded-lg border border-rose-500/50 bg-rose-950/80 px-2 py-1 text-[10px] text-rose-200 space-y-0.5">
                          <div className="font-bold flex items-center gap-1 text-rose-300">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Conflito de sala neste horário:
                          </div>
                          {cellRoomConflicts.map((rc, idx) => (
                            <div key={`${rc.location}-${rc.otherTeacher.id}-${idx}`}>
                              <strong>{rc.location}:</strong> {rc.otherTeacher.name} (
                              {SEGMENTS[rc.otherSegment].shortName}{' '}
                              {rc.otherSlot.label})
                            </div>
                          ))}
                        </div>
                      )}
                      {cellOverlaps.length > 0 && (
                        <div className="rounded-lg border border-amber-500/50 bg-amber-950/80 px-2 py-1 text-[10px] text-amber-200 space-y-0.5">
                          <div className="font-bold flex items-center gap-1 text-amber-300">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Professor no mesmo horário em:
                          </div>
                          {cellOverlaps.map((c, idx) => {
                            const otherSeg =
                              c.segmentA === tipCtx.segment &&
                              c.slotA.id === tipCtx.slotId
                                ? `${SEGMENTS[c.segmentB].shortName} ${c.slotB.label}`
                                : `${SEGMENTS[c.segmentA].shortName} ${c.slotA.label}`;
                            return <div key={idx}>• {otherSeg}</div>;
                          })}
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  (tipRoomConflictsAll.length > 0 ||
                    tipTeacherOverlapsAll.length > 0) && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-700/80 space-y-1">
                      {tipRoomConflictsAll.length > 0 && (
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-rose-300">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            {tipRoomConflictsAll.length}{' '}
                            {tipRoomConflictsAll.length === 1
                              ? 'conflito de sala'
                              : 'conflitos de sala'}
                          </span>
                        </div>
                      )}
                      {tipTeacherOverlapsAll.length > 0 && (
                        <div className="flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>
                            {tipTeacherOverlapsAll.length}{' '}
                            {tipTeacherOverlapsAll.length === 1
                              ? 'sobreposição de horário'
                              : 'sobreposições de horário'}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })()}
    </div>
  );
}
