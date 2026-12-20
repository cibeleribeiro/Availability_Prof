import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAYS,
  DEFAULT_PATIO_LOCATIONS,
  SEGMENT_LIST,
  type DayKey,
  type PatioScheduleEntry,
  type SegmentKey,
  type TeacherRecord,
  findAgrupadaClassOverlapsAtTime,
  findQuadraOccupantsAtTime,
  formatMinutesClock,
  getDayLabel,
  getLocationColorTheme,
  isQuadraLocationName,
  parseClockToMinutes,
} from '../data/schedules';
import { GridImageActions } from './GridImageActions';

interface AdminPatioAgrupadasViewProps {
  teachers: TeacherRecord[];
  availableAgrupadas: string[];
  allAvailableLocationTags: string[];
  patioEntries: PatioScheduleEntry[];
  onUpsertPatioEntries: (
    items: Array<
      Omit<PatioScheduleEntry, 'id' | 'createdAt' | 'updatedAt'> & {
        id?: string;
      }
    >
  ) => Promise<void> | void;
  onDeletePatioEntry: (id: string) => Promise<void> | void;
  historyControls?: ReactNode;
}

export function AdminPatioAgrupadasView({
  teachers,
  availableAgrupadas,
  allAvailableLocationTags,
  patioEntries,
  onUpsertPatioEntries,
  onDeletePatioEntry,
  historyControls,
}: AdminPatioAgrupadasViewProps) {
  const formRef = useRef<HTMLDivElement | null>(null);

  const allAgrupadaOptions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw: string) => {
      const clean = raw.trim().replace(/\s+/g, ' ');
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    };
    availableAgrupadas.forEach(add);
    patioEntries.forEach((e) => add(e.agrupada));
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
    );
  }, [availableAgrupadas, patioEntries]);

  const patioLocationSuggestions = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw: string) => {
      const clean = raw.trim().replace(/\s+/g, ' ');
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    };
    DEFAULT_PATIO_LOCATIONS.forEach(add);
    patioEntries.forEach((e) => add(e.location));
    allAvailableLocationTags.forEach((loc) => {
      const low = loc.toLowerCase();
      if (
        low.includes('patio') ||
        low.includes('pátio') ||
        low.includes('alpendre') ||
        low.includes('quadra')
      ) {
        add(loc);
      }
    });
    return Array.from(map.values());
  }, [patioEntries, allAvailableLocationTags]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formAgrupada, setFormAgrupada] = useState<string>(
    () => allAgrupadaOptions[0] ?? ''
  );
  const [customAgrupadaMode, setCustomAgrupadaMode] = useState(
    () => allAgrupadaOptions.length === 0
  );
  const [selectedDays, setSelectedDays] = useState<DayKey[]>(['seg']);
  const [startClock, setStartClock] = useState('10:00');
  const [endClock, setEndClock] = useState('10:30');
  const [selectedSegmentRef, setSelectedSegmentRef] = useState<
    SegmentKey | undefined
  >(undefined);
  const [patioLocation, setPatioLocation] = useState('Pátio vermelho');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchAgrupada, setSearchAgrupada] = useState('');
  const [onlyMissingAgrupadas, setOnlyMissingAgrupadas] = useState(false);

  const parsedStartMin = parseClockToMinutes(startClock);
  const parsedEndMin = parseClockToMinutes(endClock);
  const isTimeRangeValid =
    parsedStartMin !== null &&
    parsedEndMin !== null &&
    parsedEndMin > parsedStartMin;

  // Verifica em tempo real se a Quadra está livre ou ocupada em cada dia selecionado
  const quadraStatusByDay = useMemo(() => {
    if (!isTimeRangeValid || parsedStartMin === null || parsedEndMin === null) {
      return [];
    }
    return DAYS.filter((d) => selectedDays.includes(d.key)).map((day) => {
      const check = findQuadraOccupantsAtTime(
        teachers,
        patioEntries,
        day.key,
        parsedStartMin,
        parsedEndMin,
        editingId ?? undefined
      );
      return {
        day,
        ...check,
      };
    });
  }, [
    isTimeRangeValid,
    parsedStartMin,
    parsedEndMin,
    selectedDays,
    teachers,
    patioEntries,
    editingId,
  ]);

  const quadraAllSelectedFree =
    quadraStatusByDay.length > 0 && quadraStatusByDay.every((d) => d.free);
  const quadraBusyDays = quadraStatusByDay.filter((d) => !d.free);

  // Verifica se a agrupada escolhida já tem aula ou outro pátio no mesmo horário
  const agrupadaOverlapNotes = useMemo(() => {
    const cleanAg = formAgrupada.trim();
    if (
      !cleanAg ||
      !isTimeRangeValid ||
      parsedStartMin === null ||
      parsedEndMin === null
    ) {
      return { classOverlaps: [], patioPeers: [] };
    }
    const classOverlaps: Array<{
      dayLabel: string;
      teacherName: string;
      subjects: string;
      segmentName: string;
      slotLabel: string;
      groupTag: string;
    }> = [];
    const patioPeers: Array<{
      dayLabel: string;
      agrupada: string;
      location: string;
      timeRange: string;
    }> = [];

    for (const day of DAYS) {
      if (!selectedDays.includes(day.key)) continue;
      const cls = findAgrupadaClassOverlapsAtTime(
        teachers,
        cleanAg,
        day.key,
        parsedStartMin,
        parsedEndMin
      );
      for (const c of cls) {
        classOverlaps.push({
          dayLabel: day.short,
          teacherName: c.teacher.name,
          subjects: c.teacher.subjects,
          segmentName: c.segment.shortName,
          slotLabel: c.slot.label,
          groupTag: c.groupTag,
        });
      }
      for (const other of patioEntries) {
        if (editingId && other.id === editingId) continue;
        if (other.day !== day.key) continue;
        if (
          !(
            other.startMinutes < parsedEndMin &&
            parsedStartMin < other.endMinutes
          )
        ) {
          continue;
        }
        if (
          other.location.trim().toLowerCase() ===
          patioLocation.trim().toLowerCase()
        ) {
          patioPeers.push({
            dayLabel: day.short,
            agrupada: other.agrupada,
            location: other.location,
            timeRange: `${formatMinutesClock(other.startMinutes)}–${formatMinutesClock(other.endMinutes)}`,
          });
        }
      }
    }

    return { classOverlaps, patioPeers };
  }, [
    formAgrupada,
    isTimeRangeValid,
    parsedStartMin,
    parsedEndMin,
    selectedDays,
    teachers,
    patioEntries,
    editingId,
    patioLocation,
  ]);

  const filteredTableAgrupadas = useMemo(() => {
    const q = searchAgrupada.trim().toLowerCase();
    return allAgrupadaOptions.filter((ag) => {
      if (q && !ag.toLowerCase().includes(q)) return false;
      if (onlyMissingAgrupadas) {
        const hasAny = patioEntries.some(
          (e) => e.agrupada.toLowerCase() === ag.toLowerCase()
        );
        if (hasAny) return false;
      }
      return true;
    });
  }, [
    allAgrupadaOptions,
    searchAgrupada,
    onlyMissingAgrupadas,
    patioEntries,
  ]);

  function toggleDay(dayKey: DayKey): void {
    if (editingId) {
      setSelectedDays([dayKey]);
      return;
    }
    setSelectedDays((prev) =>
      prev.includes(dayKey)
        ? prev.filter((d) => d !== dayKey)
        : [...prev, dayKey]
    );
  }

  function applySegmentSlotPreset(value: string): void {
    if (!value) return;
    const [segKey, slotId] = value.split('|') as [SegmentKey, string];
    const seg = SEGMENT_LIST.find((s) => s.key === segKey);
    const slot = seg?.slots.find((sl) => sl.id === slotId);
    if (!slot) return;
    setStartClock(slot.start);
    setEndClock(slot.end);
    setSelectedSegmentRef(segKey);
  }

  function startCreateForCell(agrupada: string, dayKey: DayKey): void {
    setEditingId(null);
    setCustomAgrupadaMode(false);
    setFormAgrupada(agrupada);
    setSelectedDays([dayKey]);
    setFeedback(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function startEditEntry(entry: PatioScheduleEntry): void {
    setEditingId(entry.id);
    setCustomAgrupadaMode(false);
    setFormAgrupada(entry.agrupada);
    setSelectedDays([entry.day]);
    setStartClock(formatMinutesClock(entry.startMinutes));
    setEndClock(formatMinutesClock(entry.endMinutes));
    setSelectedSegmentRef(entry.segment);
    setPatioLocation(entry.location);
    setNotes(entry.notes ?? '');
    setFeedback(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function resetEditingState(): void {
    setEditingId(null);
    setNotes('');
  }

  async function handleSaveForm(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    const cleanAg = formAgrupada.trim().replace(/\s+/g, ' ');
    const cleanLoc = patioLocation.trim().replace(/\s+/g, ' ');
    if (
      !cleanAg ||
      !cleanLoc ||
      selectedDays.length === 0 ||
      !isTimeRangeValid ||
      parsedStartMin === null ||
      parsedEndMin === null ||
      saving
    ) {
      return;
    }

    setSaving(true);
    try {
      const items = selectedDays.map((day) => ({
        id: editingId ?? undefined,
        agrupada: cleanAg,
        day,
        startMinutes: parsedStartMin,
        endMinutes: parsedEndMin,
        location: cleanLoc,
        segment: selectedSegmentRef,
        notes: notes.trim() || undefined,
      }));
      await onUpsertPatioEntries(items);
      setFeedback(
        editingId
          ? `Pátio da agrupada ${cleanAg} atualizado!`
          : `Pátio inserido para a agrupada ${cleanAg} (${selectedDays.map((d) => getDayLabel(d)).join(', ')})!`
      );
      setEditingId(null);
      setNotes('');
      setCustomAgrupadaMode(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Formulário interativo de inserção + verificador instantâneo da Quadra */}
      <div
        ref={formRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-4 no-print"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              {editingId
                ? 'Editar Horário de Pátio da Agrupada'
                : 'Inserir Pátio por Agrupada (com verificação da Quadra)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Escolha a agrupada, os dias e o horário do pátio. Ao selecionar o horário,
              o sistema mostra na hora se a <strong>Quadra</strong> está livre ou ocupada.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
              {patioEntries.length}{' '}
              {patioEntries.length === 1
                ? 'horário de pátio salvo'
                : 'horários de pátio salvos'}
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetEditingState}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar edição
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveForm} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* 1. Agrupada */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">
                  1. Agrupada
                </label>
                {allAgrupadaOptions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomAgrupadaMode((v) => !v);
                      if (customAgrupadaMode && allAgrupadaOptions[0]) {
                        setFormAgrupada(allAgrupadaOptions[0]);
                      } else if (!customAgrupadaMode) {
                        setFormAgrupada('');
                      }
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {customAgrupadaMode
                      ? 'Escolher da lista'
                      : '+ Nova agrupada'}
                  </button>
                )}
              </div>
              {customAgrupadaMode || allAgrupadaOptions.length === 0 ? (
                <input
                  type="text"
                  value={formAgrupada}
                  onChange={(e) => setFormAgrupada(e.target.value)}
                  placeholder="Ex: Nido, I, II, III..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              ) : (
                <select
                  value={formAgrupada}
                  onChange={(e) => setFormAgrupada(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  {allAgrupadaOptions.map((ag) => (
                    <option key={ag} value={ag}>
                      Agrupada {ag}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 2. Dia(s) da semana */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">
                  2. Dia{editingId ? '' : '(s)'} da semana
                </label>
                {!editingId && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDays(
                        selectedDays.length === DAYS.length
                          ? ['seg']
                          : DAYS.map((d) => d.key)
                      )
                    }
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    {selectedDays.length === DAYS.length
                      ? 'Só Segunda'
                      : 'Seg a Sex'}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((d) => {
                  const active = selectedDays.includes(d.key);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => toggleDay(d.key)}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Horário do Pátio */}
            <div className="space-y-1.5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-600" />
                  3. Horário do Pátio
                </label>
                <select
                  value=""
                  onChange={(e) => applySegmentSlotPreset(e.target.value)}
                  aria-label="Copiar horário de uma aula da grade"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Copiar de um horário da grade...</option>
                  {SEGMENT_LIST.map((seg) => (
                    <optgroup key={seg.key} label={seg.name}>
                      {seg.slots.map((sl) => (
                        <option
                          key={`${seg.key}|${sl.id}`}
                          value={`${seg.key}|${sl.id}`}
                        >
                          {seg.shortName}: {sl.label}
                          {sl.note ? ` (${sl.note})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Início:
                  </span>
                  <input
                    type="time"
                    value={startClock}
                    onChange={(e) => {
                      setStartClock(e.target.value);
                      setSelectedSegmentRef(undefined);
                    }}
                    className="w-full text-xs font-bold text-slate-900 focus:outline-none tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Fim:
                  </span>
                  <input
                    type="time"
                    value={endClock}
                    onChange={(e) => {
                      setEndClock(e.target.value);
                      setSelectedSegmentRef(undefined);
                    }}
                    className="w-full text-xs font-bold text-slate-900 focus:outline-none tabular-nums"
                  />
                </div>
              </div>
              {!isTimeRangeValid && (
                <p className="text-[11px] font-semibold text-rose-600">
                  O horário final precisa ser maior que o horário inicial.
                </p>
              )}
            </div>
          </div>

          {/* PAINEL EM TEMPO REAL: STATUS DA QUADRA NO HORÁRIO ESCOLHIDO */}
          {isTimeRangeValid && selectedDays.length > 0 && (
            <div
              className={`rounded-xl border p-3.5 space-y-2 transition ${
                quadraAllSelectedFree
                  ? 'border-emerald-300 bg-emerald-50/80 text-emerald-950'
                  : 'border-amber-300 bg-amber-50/85 text-amber-950'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                  {quadraAllSelectedFree ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>
                        Quadra LIVRE neste horário ({startClock} – {endClock})!
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      <span>
                        Quadra OCUPADA neste horário em{' '}
                        {quadraBusyDays.length === 1
                          ? quadraBusyDays[0].day.label
                          : `${quadraBusyDays.length} dias`}
                        :
                      </span>
                    </>
                  )}
                </div>

                {quadraAllSelectedFree &&
                  !isQuadraLocationName(patioLocation) && (
                    <button
                      type="button"
                      onClick={() => setPatioLocation('Quadra')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer shrink-0"
                    >
                      <Check className="h-3 w-3" />
                      Usar Quadra neste horário
                    </button>
                  )}
              </div>

              {!quadraAllSelectedFree && (
                <div className="space-y-1.5 pl-6 text-xs">
                  {quadraStatusByDay.map(({ day, free, occupants }) =>
                    free ? (
                      <div
                        key={day.key}
                        className="flex items-center gap-1.5 text-emerald-800 font-semibold"
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" />
                        <span>{day.label}: Quadra livre!</span>
                      </div>
                    ) : (
                      <div key={day.key} className="space-y-0.5">
                        <div className="font-bold text-rose-900">
                          {day.label} — Quadra ocupada por:
                        </div>
                        <ul className="space-y-0.5 pl-3">
                          {occupants.map((occ, i) => (
                            <li
                              key={`${day.key}-${i}`}
                              className="text-[11px] text-amber-950"
                            >
                              • <strong>{occ.label}</strong> ({occ.detail}) —{' '}
                              <span className="font-semibold">
                                {occ.location}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  )}
                </div>
              )}

              {(agrupadaOverlapNotes.classOverlaps.length > 0 ||
                agrupadaOverlapNotes.patioPeers.length > 0) && (
                <div className="pt-2 border-t border-black/10 space-y-1 text-[11px]">
                  {agrupadaOverlapNotes.classOverlaps.map((ov, idx) => (
                    <div
                      key={`cls-${idx}`}
                      className="flex items-center gap-1.5 text-amber-900 font-medium"
                    >
                      <AlertTriangle className="h-3 w-3 text-amber-700 shrink-0" />
                      <span>
                        Atenção: Agrupada <strong>{formAgrupada}</strong> tem
                        aula em {ov.dayLabel} ({ov.slotLabel}) com{' '}
                        <strong>{ov.teacherName}</strong> ({ov.subjects} •{' '}
                        {ov.groupTag}).
                      </span>
                    </div>
                  ))}
                  {agrupadaOverlapNotes.patioPeers.map((pp, idx) => (
                    <div
                      key={`peer-${idx}`}
                      className="flex items-center gap-1.5 text-indigo-900 font-medium"
                    >
                      <MapPin className="h-3 w-3 text-indigo-600 shrink-0" />
                      <span>
                        Dividindo espaço em {pp.dayLabel} ({pp.timeRange}):{' '}
                        Agrupada <strong>{pp.agrupada}</strong> também usa{' '}
                        <strong>{pp.location}</strong>.
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. Local do Pátio + Observação + Botão Salvar */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr_auto] gap-3 items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-indigo-600" />
                4. Local do Pátio
              </label>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {patioLocationSuggestions.map((loc) => {
                  const selected =
                    patioLocation.trim().toLowerCase() === loc.toLowerCase();
                  const isQuadraOption = isQuadraLocationName(loc);
                  const lTheme = getLocationColorTheme(
                    loc,
                    allAvailableLocationTags
                  );
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setPatioLocation(loc)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${lTheme.badge} ${
                        selected
                          ? 'ring-2 ring-indigo-600 shadow-2xs'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${lTheme.dot}`}
                      />
                      <span>{loc}</span>
                      {isQuadraOption && isTimeRangeValid && selectedDays.length > 0 && (
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold ${
                            quadraAllSelectedFree
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {quadraAllSelectedFree ? 'Livre' : 'Ocupada'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={patioLocation}
                onChange={(e) => setPatioLocation(e.target.value)}
                placeholder="Ou digite o local do pátio (ex: Pátio Vermelho, Alpendre...)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Lanche + Pátio"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <button
              type="submit"
              disabled={
                saving ||
                !formAgrupada.trim() ||
                !patioLocation.trim() ||
                selectedDays.length === 0 ||
                !isTimeRangeValid
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-45 shadow-xs transition cursor-pointer"
            >
              {editingId ? (
                <>
                  <Check className="h-4 w-4" />
                  Salvar alterações
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Inserir Pátio
                </>
              )}
            </button>
          </div>

          {isQuadraLocationName(patioLocation) && quadraBusyDays.length > 0 && (
            <p className="text-xs font-semibold text-rose-700 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Aviso: você selecionou um local com Quadra, porém a Quadra já está
              ocupada nesse horário. Escolha outro espaço (como Pátio vermelho ou
              Alpendre) ou salve ciente da sobreposição.
            </p>
          )}

          {feedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                {feedback}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Tabela Semanal de Pátio por Agrupada */}
      <div
        data-image-capture
        className="rounded-2xl border border-slate-200 bg-white shadow-sm print-card print-scope-target print-avoid-break"
      >
        <div className="sticky top-16 z-20 rounded-t-2xl px-5 py-3.5 border-b border-amber-200 bg-amber-50/90 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2 print-sticky-reset">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays className="h-4 w-4 text-amber-600 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold">
                Horários de Pátio por Agrupada (Segunda a Sexta)
              </h3>
              <span className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                {filteredTableAgrupadas.length}{' '}
                {filteredTableAgrupadas.length === 1
                  ? 'agrupada'
                  : 'agrupadas'}
              </span>
            </div>
            <p className="text-[11px] text-amber-900/80">
              Cada horário salvo indica automaticamente se a <strong>Quadra</strong> está{' '}
              <span className="font-semibold text-emerald-800">livre</span> ou{' '}
              <span className="font-semibold text-rose-800">ocupada</span> no mesmo intervalo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchAgrupada}
                onChange={(e) => setSearchAgrupada(e.target.value)}
                placeholder="Buscar agrupada..."
                className="w-36 rounded-xl border border-amber-300 bg-white pl-8 pr-6 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
              />
              {searchAgrupada && (
                <button
                  type="button"
                  onClick={() => setSearchAgrupada('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-amber-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyMissingAgrupadas}
                onChange={(e) => setOnlyMissingAgrupadas(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span>Só sem pátio</span>
            </label>

            <GridImageActions
              title="Pátio por Agrupada"
              fileBaseName="patio-por-agrupada"
              compact
              printLabel="Imprimir Tabela"
            />
            {historyControls}
          </div>
        </div>

        {filteredTableAgrupadas.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {allAgrupadaOptions.length === 0
              ? 'Nenhuma agrupada encontrada ainda. Digite uma agrupada no formulário acima para inserir o primeiro horário de pátio.'
              : 'Nenhuma agrupada corresponde aos filtros atuais.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-b-2xl print-scroll-reset">
            <table className="w-full table-fixed border-collapse min-w-[780px] print-table">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[135px] sm:w-[155px]">
                    Agrupada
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
                {filteredTableAgrupadas.map((ag) => {
                  const totalForAg = patioEntries.filter(
                    (e) => e.agrupada.toLowerCase() === ag.toLowerCase()
                  ).length;

                  return (
                    <tr
                      key={ag}
                      className="hover:bg-slate-50/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 align-top border-r border-slate-100">
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100/80 px-2.5 py-1 text-xs font-bold text-amber-950">
                          <span>Agrupada {ag}</span>
                        </div>
                        <div className="mt-1 text-[10.5px] text-slate-500">
                          {totalForAg}{' '}
                          {totalForAg === 1
                            ? 'pátio cadastrado'
                            : 'pátios cadastrados'}
                        </div>
                      </td>

                      {DAYS.map((day) => {
                        const cellEntries = patioEntries
                          .filter(
                            (e) =>
                              e.day === day.key &&
                              e.agrupada.toLowerCase() === ag.toLowerCase()
                          )
                          .sort(
                            (a, b) =>
                              a.startMinutes - b.startMinutes ||
                              a.endMinutes - b.endMinutes
                          );

                        return (
                          <td key={day.key} className="py-2 px-1.5 align-top">
                            <div className="min-h-[60px] rounded-xl border border-slate-200 bg-white p-1.5 space-y-1.5">
                              {cellEntries.map((entry) => {
                                const lTheme = getLocationColorTheme(
                                  entry.location,
                                  allAvailableLocationTags
                                );
                                const quadraCheck = findQuadraOccupantsAtTime(
                                  teachers,
                                  patioEntries,
                                  day.key,
                                  entry.startMinutes,
                                  entry.endMinutes,
                                  entry.id
                                );
                                const usesQuadra = isQuadraLocationName(
                                  entry.location
                                );
                                const timeLabel = `${formatMinutesClock(entry.startMinutes)}–${formatMinutesClock(entry.endMinutes)}`;

                                return (
                                  <div
                                    key={entry.id}
                                    className={`rounded-lg border p-1.5 text-[11px] space-y-1 ${lTheme.badge}`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-bold tabular-nums">
                                        {timeLabel}
                                      </span>
                                      <div className="inline-flex items-center gap-0.5 no-print">
                                        <button
                                          type="button"
                                          onClick={() => startEditEntry(entry)}
                                          title="Editar horário de pátio"
                                          className="rounded p-0.5 hover:bg-white/75 text-slate-700 cursor-pointer"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void onDeletePatioEntry(entry.id)
                                          }
                                          title="Excluir horário de pátio"
                                          className="rounded p-0.5 hover:bg-rose-200/80 text-rose-700 cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 font-semibold">
                                      <span
                                        className={`h-2 w-2 rounded-full shrink-0 ${lTheme.dot}`}
                                      />
                                      <span className="truncate">
                                        {entry.location}
                                      </span>
                                    </div>

                                    <div
                                      title={
                                        quadraCheck.free
                                          ? 'Quadra está 100% livre neste horário'
                                          : `Quadra ocupada por: ${quadraCheck.occupants
                                              .map(
                                                (o) => `${o.label} (${o.detail})`
                                              )
                                              .join('; ')}`
                                      }
                                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold border ${
                                        quadraCheck.free
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                          : usesQuadra
                                            ? 'border-rose-400 bg-rose-100 text-rose-900'
                                            : 'border-amber-300 bg-amber-50 text-amber-900'
                                      }`}
                                    >
                                      {quadraCheck.free ? (
                                        <>
                                          <Check className="h-2.5 w-2.5 shrink-0" />
                                          <span>
                                            {usesQuadra
                                              ? 'Quadra confirmada'
                                              : 'Quadra livre'}
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                          <span>
                                            {usesQuadra
                                              ? 'Conflito Quadra!'
                                              : 'Quadra ocupada'}
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    {entry.notes && (
                                      <div className="text-[10px] opacity-85 italic truncate">
                                        {entry.notes}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}

                              <button
                                type="button"
                                onClick={() => startCreateForCell(ag, day.key)}
                                className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 py-1 text-[10.5px] font-semibold text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-700 transition cursor-pointer no-print"
                              >
                                <Plus className="h-3 w-3" />
                                {cellEntries.length === 0
                                  ? 'Inserir pátio'
                                  : 'Mais um'}
                              </button>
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
    </div>
  );
}
