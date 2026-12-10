import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Edit3,
  FileText,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  User,
} from 'lucide-react';
import {
  DAYS,
  SEGMENTS,
  SEGMENT_LIST,
  SUGGESTED_SUBJECTS,
  type AvailabilityMap,
  type DayKey,
  type SegmentKey,
  type TeacherRecord,
  countSegmentSlots,
  countTotalSlots,
  createEmptyAvailability,
  detectOverlaps,
  getDayLabel,
  isSlotAllowedOnDay,
  normalizeAvailability,
} from '../data/schedules';
import { saveTeacher } from '../services/storage';
import { ScheduleGrid } from './ScheduleGrid';

const TEACHER_DRAFT_STORAGE_KEY = 'gradedocente_teacher_draft_v1';

interface TeacherPortalProps {
  existingTeachers: TeacherRecord[];
  editingTeacher?: TeacherRecord | null;
  editSource?: 'teacher' | 'admin';
  onCancelExternalEdit?: () => void;
}

function normalizeTeacherName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function TeacherPortal({
  existingTeachers,
  editingTeacher,
  editSource = 'teacher',
  onCancelExternalEdit,
}: TeacherPortalProps) {
  const [draftInit] = useState<{
    name?: string;
    subjects?: string;
    contact?: string;
    notes?: string;
    segments?: SegmentKey[];
    availability?: AvailabilityMap;
  }>(() => {
    if (editingTeacher) return {};
    try {
      const raw = localStorage.getItem(TEACHER_DRAFT_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const [editingId, setEditingId] = useState<string | undefined>(editingTeacher?.id);
  const [createdAt, setCreatedAt] = useState<string | undefined>(
    editingTeacher?.createdAt
  );
  const [name, setName] = useState(editingTeacher?.name ?? draftInit.name ?? '');
  const [subjects, setSubjects] = useState(
    editingTeacher?.subjects ?? draftInit.subjects ?? ''
  );
  const [contact, setContact] = useState(
    editingTeacher?.contact ?? draftInit.contact ?? ''
  );
  const [notes, setNotes] = useState(editingTeacher?.notes ?? draftInit.notes ?? '');
  const [selectedSegments, setSelectedSegments] = useState<SegmentKey[]>(
    editingTeacher?.segments ??
      (Array.isArray(draftInit.segments) ? draftInit.segments : [])
  );
  const [availability, setAvailability] = useState<AvailabilityMap>(() =>
    editingTeacher
      ? normalizeAvailability(editingTeacher.availability)
      : draftInit.availability
        ? normalizeAvailability(draftInit.availability)
        : createEmptyAvailability()
  );

  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [dismissedDuplicateId, setDismissedDuplicateId] = useState<string | null>(null);
  const [duplicateModalTeacher, setDuplicateModalTeacher] =
    useState<TeacherRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedRecord, setSavedRecord] = useState<TeacherRecord | null>(null);

  useEffect(() => {
    if (editingTeacher || editingId || savedRecord) return;
    try {
      const hasAnyData =
        Boolean(name.trim()) ||
        Boolean(subjects.trim()) ||
        Boolean(contact.trim()) ||
        Boolean(notes.trim()) ||
        selectedSegments.length > 0;
      if (!hasAnyData) {
        localStorage.removeItem(TEACHER_DRAFT_STORAGE_KEY);
        return;
      }
      localStorage.setItem(
        TEACHER_DRAFT_STORAGE_KEY,
        JSON.stringify({
          name,
          subjects,
          contact,
          notes,
          segments: selectedSegments,
          availability,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [
    editingTeacher,
    editingId,
    savedRecord,
    name,
    subjects,
    contact,
    notes,
    selectedSegments,
    availability,
  ]);

  const matchingExistingTeacher = useMemo(() => {
    const normalized = normalizeTeacherName(name);
    if (normalized.length < 2) return null;
    const match = existingTeachers.find(
      (t) => normalizeTeacherName(t.name) === normalized
    );
    if (!match) return null;
    if (editingId && match.id === editingId) return null;
    return match;
  }, [name, existingTeachers, editingId]);

  const overlaps = useMemo(
    () => detectOverlaps(availability, selectedSegments),
    [availability, selectedSegments]
  );

  const totalSlots = useMemo(
    () => countTotalSlots(availability, selectedSegments),
    [availability, selectedSegments]
  );

  const filteredExisting = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return existingTeachers.slice(0, 8);
    return existingTeachers
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) || t.subjects.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [existingTeachers, lookupQuery]);

  function loadTeacherIntoForm(teacher: TeacherRecord) {
    setEditingId(teacher.id);
    setCreatedAt(teacher.createdAt);
    setName(teacher.name);
    setSubjects(teacher.subjects);
    setContact(teacher.contact);
    setNotes(teacher.notes);
    setSelectedSegments([...teacher.segments]);
    setAvailability(normalizeAvailability(teacher.availability));
    setLookupOpen(false);
    setLookupQuery('');
    setDismissedDuplicateId(null);
    setDuplicateModalTeacher(null);
    setSavedRecord(null);
    setErrorMessage(null);
  }

  function startRedoFromScratch(teacher: TeacherRecord) {
    setEditingId(teacher.id);
    setCreatedAt(teacher.createdAt);
    setName(teacher.name);
    if (!subjects.trim()) setSubjects(teacher.subjects);
    if (!contact.trim()) setContact(teacher.contact);
    setSelectedSegments([]);
    setAvailability(createEmptyAvailability());
    setDismissedDuplicateId(null);
    setDuplicateModalTeacher(null);
    setErrorMessage(null);
  }

  function resetForm() {
    try {
      localStorage.removeItem(TEACHER_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setEditingId(undefined);
    setCreatedAt(undefined);
    setName('');
    setSubjects('');
    setContact('');
    setNotes('');
    setSelectedSegments([]);
    setAvailability(createEmptyAvailability());
    setDismissedDuplicateId(null);
    setDuplicateModalTeacher(null);
    setSavedRecord(null);
    setErrorMessage(null);
    onCancelExternalEdit?.();
  }

  function toggleSegment(segKey: SegmentKey) {
    setSelectedSegments((prev) =>
      prev.includes(segKey) ? prev.filter((k) => k !== segKey) : [...prev, segKey]
    );
    setErrorMessage(null);
  }

  function addSuggestedSubject(subj: string) {
    const currentList = subjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (currentList.some((s) => s.toLowerCase() === subj.toLowerCase())) return;
    setSubjects(currentList.length > 0 ? `${currentList.join(', ')}, ${subj}` : subj);
  }

  function handleToggleSlot(segment: SegmentKey, day: DayKey, slotId: string) {
    setAvailability((prev) => {
      const current = prev[segment][day];
      const exists = current.includes(slotId);
      const nextDay = exists
        ? current.filter((id) => id !== slotId)
        : [...current, slotId];
      return {
        ...prev,
        [segment]: {
          ...prev[segment],
          [day]: nextDay,
        },
      };
    });
  }

  function handleToggleDay(segment: SegmentKey, day: DayKey) {
    const validIds = SEGMENTS[segment].slots
      .filter((s) => isSlotAllowedOnDay(s, day))
      .map((s) => s.id);

    setAvailability((prev) => {
      const current = prev[segment][day];
      const allSelected = validIds.every((id) => current.includes(id));
      return {
        ...prev,
        [segment]: {
          ...prev[segment],
          [day]: allSelected ? [] : validIds,
        },
      };
    });
  }

  function handleToggleRow(segment: SegmentKey, slotId: string) {
    const slot = SEGMENTS[segment].slots.find((s) => s.id === slotId);
    if (!slot) return;
    const validDays = DAYS.filter((d) => isSlotAllowedOnDay(slot, d.key)).map(
      (d) => d.key
    );

    setAvailability((prev) => {
      const allSelected = validDays.every((d) => prev[segment][d].includes(slotId));
      const updatedSeg = { ...prev[segment] };
      for (const d of validDays) {
        updatedSeg[d] = allSelected
          ? updatedSeg[d].filter((id) => id !== slotId)
          : Array.from(new Set([...updatedSeg[d], slotId]));
      }
      return {
        ...prev,
        [segment]: updatedSeg,
      };
    });
  }

  function handleTogglePeriod(segment: SegmentKey, period: 'manha' | 'tarde') {
    const periodSlots = SEGMENTS[segment].slots.filter((s) => s.period === period);
    setAvailability((prev) => {
      const allSelected = periodSlots.every((slot) =>
        DAYS.filter((d) => isSlotAllowedOnDay(slot, d.key)).every((d) =>
          prev[segment][d.key].includes(slot.id)
        )
      );
      const updatedSeg = { ...prev[segment] };
      for (const day of DAYS) {
        const validIds = periodSlots
          .filter((s) => isSlotAllowedOnDay(s, day.key))
          .map((s) => s.id);
        if (allSelected) {
          const removeSet = new Set(validIds);
          updatedSeg[day.key] = updatedSeg[day.key].filter((id) => !removeSet.has(id));
        } else {
          updatedSeg[day.key] = Array.from(
            new Set([...updatedSeg[day.key], ...validIds])
          );
        }
      }
      return { ...prev, [segment]: updatedSeg };
    });
  }

  function handleSelectAllSegment(segment: SegmentKey) {
    const updatedSeg = { seg: [] as string[], ter: [] as string[], qua: [] as string[], qui: [] as string[], sex: [] as string[] };
    for (const day of DAYS) {
      updatedSeg[day.key] = SEGMENTS[segment].slots
        .filter((s) => isSlotAllowedOnDay(s, day.key))
        .map((s) => s.id);
    }
    setAvailability((prev) => ({ ...prev, [segment]: updatedSeg }));
  }

  function handleClearSegment(segment: SegmentKey) {
    setAvailability((prev) => ({
      ...prev,
      [segment]: { seg: [], ter: [], qua: [], qui: [], sex: [] },
    }));
  }

  async function persistTeacher(
    resolvedId?: string,
    resolvedCreatedAt?: string
  ) {
    setSaving(true);
    try {
      // Limpa segmentos não selecionados antes de salvar
      const cleanedAvailability = createEmptyAvailability();
      for (const seg of selectedSegments) {
        cleanedAvailability[seg] = availability[seg];
      }

      const existingMatch = resolvedId
        ? existingTeachers.find((t) => t.id === resolvedId)
        : undefined;

      const saved = await saveTeacher(
        {
          id: resolvedId,
          createdAt: resolvedCreatedAt,
          name,
          subjects,
          contact,
          notes,
          locations: existingMatch?.locations ?? editingTeacher?.locations ?? [],
          groups: existingMatch?.groups ?? editingTeacher?.groups ?? [],
          slotGroups: existingMatch?.slotGroups ?? editingTeacher?.slotGroups ?? {},
          originalSlotGroups:
            editSource === 'admin' ? editingTeacher?.originalSlotGroups : undefined,
          slotLocations:
            existingMatch?.slotLocations ?? editingTeacher?.slotLocations ?? {},
          originalSlotLocations:
            editSource === 'admin' ? editingTeacher?.originalSlotLocations : undefined,
          segments: selectedSegments,
          availability: cleanedAvailability,
          originalSegments:
            editSource === 'admin' ? editingTeacher?.originalSegments : undefined,
          originalAvailability:
            editSource === 'admin' ? editingTeacher?.originalAvailability : undefined,
        },
        { source: editSource }
      );
      if (!editingTeacher && !resolvedId) {
        try {
          localStorage.removeItem(TEACHER_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore
        }
      }
      setDuplicateModalTeacher(null);
      setSavedRecord(saved);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setErrorMessage(
        'Não foi possível salvar a disponibilidade. Verifique a conexão e tente novamente.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage('Por favor, informe o nome completo do professor.');
      return;
    }
    if (!subjects.trim()) {
      setErrorMessage('Por favor, informe a(s) disciplina(s) ou área de atuação.');
      return;
    }
    if (selectedSegments.length === 0) {
      setErrorMessage('Selecione pelo menos um segmento (Infantil, Fundamental I ou Fundamental II).');
      return;
    }
    if (totalSlots === 0) {
      setErrorMessage('Marque pelo menos um horário disponível na grade antes de salvar.');
      return;
    }

    // Se já existe um cadastro com o mesmo nome e o professor ainda não confirmou refazer, perguntar explicitamente
    if (matchingExistingTeacher) {
      setDuplicateModalTeacher(matchingExistingTeacher);
      return;
    }

    await persistTeacher(editingId, createdAt);
  }

  // Tela de confirmação após salvar
  if (savedRecord) {
    const savedOverlaps = detectOverlaps(
      savedRecord.availability,
      savedRecord.segments
    );

    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Disponibilidade registrada com sucesso!
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Os horários de <strong>{savedRecord.name}</strong> ({savedRecord.subjects})
                  foram salvos e já estão disponíveis para a coordenação.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                Imprimir / PDF
              </button>
              <button
                type="button"
                onClick={() => loadTeacherIntoForm(savedRecord)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
              >
                <Edit3 className="h-4 w-4" />
                Editar horários
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Novo professor
              </button>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-5 text-sm">
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Professor</div>
              <div className="font-semibold text-slate-900 mt-0.5">{savedRecord.name}</div>
              {savedRecord.contact && (
                <div className="text-xs text-slate-500 mt-0.5">{savedRecord.contact}</div>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Disciplina(s)</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {savedRecord.subjects}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Total de horários</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {countTotalSlots(savedRecord.availability, savedRecord.segments)} faixas
                marcadas
              </div>
            </div>
          </div>

          {savedRecord.notes && (
            <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Observações:
              </span>
              <p className="text-slate-700 mt-1">{savedRecord.notes}</p>
            </div>
          )}
        </div>

        {/* Comprovante visual das grades */}
        <div className="space-y-5">
          {savedRecord.segments.map((segKey) => (
            <ScheduleGrid
              key={segKey}
              segmentKey={segKey}
              availability={savedRecord.availability}
              overlaps={savedOverlaps}
              readOnly
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Banner de edição ou busca de cadastro existente */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50/90 via-white to-slate-50 px-5 py-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarCheck2 className="h-5 w-5 text-indigo-600" />
            {editingId
              ? `Editando disponibilidade: ${name || 'Professor'}`
              : 'Informe sua disponibilidade de horários'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
            Preencha seus dados, escolha seu(s) segmento(s) e marque os horários que já
            disponibilizou esse ano, adicionando novos horários livres de segunda a
            sexta-feira, caso desejar.
          </p>
          <p className="text-xs font-medium text-indigo-800 mt-1.5">
            *Caso necessite de mudanças maiores, comunique-se primeiro com a coordenação
            para depois preencher.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Cancelar edição
            </button>
          )}
          {existingTeachers.length > 0 && (
            <button
              type="button"
              onClick={() => setLookupOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition cursor-pointer shadow-2xs"
            >
              <Search className="h-3.5 w-3.5" />
              Já cadastrou? Editar
            </button>
          )}
        </div>
      </div>

      {/* Painel rápido para localizar e editar um cadastro anterior */}
      {lookupOpen && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
              Buscar cadastro existente para atualizar
            </span>
            <button
              type="button"
              onClick={() => setLookupOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Fechar
            </button>
          </div>
          <input
            type="text"
            value={lookupQuery}
            onChange={(e) => setLookupQuery(e.target.value)}
            placeholder="Digite seu nome ou disciplina..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredExisting.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => loadTeacherIntoForm(t)}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50/50 transition cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800">{t.name}</div>
                  <div className="text-xs text-slate-500">{t.subjects}</div>
                </div>
                <span className="text-xs font-semibold text-indigo-600">Carregar →</span>
              </button>
            ))}
            {filteredExisting.length === 0 && (
              <p className="text-xs text-slate-500 col-span-2 py-2">
                Nenhum professor encontrado com esse filtro.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Passo 1: Dados do Professor */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
            1
          </span>
          <h2 className="text-base font-bold text-slate-900">Identificação do Professor</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="teacher-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Nome completo <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                id="teacher-name"
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setDismissedDuplicateId(null);
                }}
                placeholder="Ex.: Maria Clara Fernandes"
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 transition"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="teacher-contact"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              WhatsApp ou E-mail <span className="text-slate-400 font-normal">(opcional)</span>
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                id="teacher-contact"
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Ex.: (11) 99999-9999 ou nome@escola.com"
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 transition"
              />
            </div>
          </div>
        </div>

        {/* Pergunta imediata se o mesmo nome já foi cadastrado */}
        {matchingExistingTeacher &&
          dismissedDuplicateId !== matchingExistingTeacher.id && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-amber-950 space-y-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-amber-950">
                    Já existe uma disponibilidade cadastrada para &ldquo;
                    {matchingExistingTeacher.name}&rdquo;
                  </h3>
                  <p className="text-xs text-amber-900 mt-0.5">
                    Disciplina: <strong>{matchingExistingTeacher.subjects}</strong> •{' '}
                    {countTotalSlots(
                      matchingExistingTeacher.availability,
                      matchingExistingTeacher.segments
                    )}{' '}
                    horários marcados (enviado em{' '}
                    {new Date(matchingExistingTeacher.updatedAt).toLocaleDateString(
                      'pt-BR'
                    )}
                    ). <strong>Você deseja refazer sua disponibilidade?</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-8">
                <button
                  type="button"
                  onClick={() => loadTeacherIntoForm(matchingExistingTeacher)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition cursor-pointer shadow-2xs"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Sim, carregar horários atuais para ajustar
                </button>
                <button
                  type="button"
                  onClick={() => startRedoFromScratch(matchingExistingTeacher)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Sim, refazer do zero
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedDuplicateId(matchingExistingTeacher.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Não
                </button>
              </div>
            </div>
          )}

        <div>
          <label
            htmlFor="teacher-subjects"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Disciplina(s) / Área de atuação <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <BookOpen className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="teacher-subjects"
              type="text"
              required
              value={subjects}
              onChange={(e) => setSubjects(e.target.value)}
              placeholder="Ex.: Matemática, Educação Física, Polivalente..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 transition"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTED_SUBJECTS.map((subj) => (
              <button
                key={subj}
                type="button"
                onClick={() => addSuggestedSubject(subj)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
              >
                + {subj}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="teacher-notes"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Observações extras <span className="text-slate-400 font-normal">(opcional)</span>
          </label>
          <div className="relative">
            <FileText className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <textarea
              id="teacher-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Preferência por aulas geminadas, restrições de deslocamento entre unidades, disponibilidade para substituições..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 transition"
            />
          </div>
        </div>
      </section>

      {/* Passo 2: Seleção de Segmentos */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
              2
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Em qual(is) segmento(s) você atua?
              </h2>
              <p className="text-xs text-slate-500">
                Você pode selecionar um ou mais segmentos para preencher a grade de cada um.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {SEGMENT_LIST.map((seg) => {
            const active = selectedSegments.includes(seg.key);
            const count = countSegmentSlots(availability, seg.key);

            return (
              <button
                key={seg.key}
                type="button"
                onClick={() => toggleSegment(seg.key)}
                aria-pressed={active}
                className={`relative flex flex-col items-start rounded-2xl border-2 p-4 text-left transition-all cursor-pointer ${
                  active
                    ? `${seg.accentBorder} ${seg.accentSoft} shadow-xs`
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={`text-sm font-bold ${
                      active ? seg.accentText : 'text-slate-800'
                    }`}
                  >
                    {seg.name}
                  </span>
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border text-xs font-bold transition ${
                      active
                        ? `${seg.accentBg} border-transparent ${seg.accentOnBg}`
                        : 'border-slate-300 bg-white text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {seg.subtitle}
                </p>
                {active && (
                  <span
                    className={`mt-3 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${seg.badgeClasses}`}
                  >
                    {count} {count === 1 ? 'horário marcado' : 'horários marcados'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Passo 3: Grades de Horário */}
      {selectedSegments.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                3
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Marque seus horários disponíveis
                </h2>
                <p className="text-xs text-slate-500">
                  Clique nos quadrinhos correspondentes aos horários em que você pode dar
                  aula.
                </p>
              </div>
            </div>
          </div>

          {/* Alerta visual de sobreposição */}
          {overlaps.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5 text-amber-950 shadow-2xs">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <div>
                    <h3 className="text-sm font-bold text-amber-900">
                      Atenção: {overlaps.length}{' '}
                      {overlaps.length === 1
                        ? 'sobreposição de horário detectada'
                        : 'sobreposições de horários detectadas'}
                    </h3>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Você marcou horários que coincidem parcial ou totalmente no mesmo dia.
                      Você pode manter assim caso esteja indicando{' '}
                      <strong>opções alternativas de encaixe</strong> para a coordenação, ou
                      desmarcar um deles para evitar conflito.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {overlaps.slice(0, 12).map((c, idx) => (
                      <span
                        key={`${c.day}_${c.slotA.id}_${c.slotB.id}_${idx}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-amber-900"
                      >
                        <strong>{getDayLabel(c.day).split('-')[0]}:</strong>{' '}
                        {c.isSameSegment ? (
                          <>
                            {SEGMENTS[c.segmentA].shortName} ({c.slotA.label} ×{' '}
                            {c.slotB.label})
                          </>
                        ) : (
                          <>
                            {SEGMENTS[c.segmentA].shortName} {c.slotA.label} ×{' '}
                            {SEGMENTS[c.segmentB].shortName} {c.slotB.label}
                          </>
                        )}
                      </span>
                    ))}
                    {overlaps.length > 12 && (
                      <span className="inline-flex items-center rounded-lg bg-amber-200/70 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                        +{overlaps.length - 12} outras
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-6">
            {SEGMENT_LIST.filter((s) => selectedSegments.includes(s.key)).map((seg) => (
              <ScheduleGrid
                key={seg.key}
                segmentKey={seg.key}
                availability={availability}
                overlaps={overlaps}
                onToggleSlot={handleToggleSlot}
                onToggleDay={handleToggleDay}
                onToggleRow={handleToggleRow}
                onTogglePeriod={handleTogglePeriod}
                onSelectAllSegment={handleSelectAllSegment}
                onClearSegment={handleClearSegment}
              />
            ))}
          </div>
        </section>
      )}

      {/* Erro de validação */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Barra fixa inferior de envio */}
      <div className="sticky bottom-3 z-20 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md px-5 py-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            {totalSlots} {totalSlots === 1 ? 'horário selecionado' : 'horários selecionados'}
          </span>
          {selectedSegments.length > 0 && (
            <span className="text-slate-400">
              •{' '}
              {selectedSegments
                .map(
                  (s) => `${SEGMENTS[s].shortName}: ${countSegmentSlots(availability, s)}`
                )
                .join(' | ')}
            </span>
          )}
          {overlaps.length > 0 && (
            <span className="font-medium text-amber-700">
              • {overlaps.length}{' '}
              {overlaps.length === 1 ? 'sobreposição' : 'sobreposições'}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving
            ? 'Salvando...'
            : editingId
              ? 'Atualizar Disponibilidade'
              : 'Enviar Disponibilidade'}
        </button>
      </div>

      {/* Modal de confirmação caso o mesmo nome já exista ao enviar */}
      {duplicateModalTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setDuplicateModalTeacher(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Nome já cadastrado
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Já existe uma disponibilidade registrada para{' '}
                  <strong>{duplicateModalTeacher.name}</strong> (
                  {duplicateModalTeacher.subjects}) com{' '}
                  <strong>
                    {countTotalSlots(
                      duplicateModalTeacher.availability,
                      duplicateModalTeacher.segments
                    )}{' '}
                    horários marcados
                  </strong>
                  .
                </p>
                <p className="text-xs font-semibold text-slate-800 mt-2">
                  Você deseja refazer e substituir a disponibilidade anterior?
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  persistTeacher(
                    duplicateModalTeacher.id,
                    duplicateModalTeacher.createdAt
                  )
                }
                className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition cursor-pointer shadow-xs"
              >
                {saving ? 'Salvando...' : 'Sim, refazer e substituir a anterior'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => loadTeacherIntoForm(duplicateModalTeacher)}
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
              >
                Carregar minha disponibilidade anterior para editar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setDuplicateModalTeacher(null)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Não, cancelar e voltar ao formulário
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
