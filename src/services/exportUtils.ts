import * as XLSX from 'xlsx';
import {
  DAYS,
  SEGMENTS,
  SEGMENT_LIST,
  type DayKey,
  type SegmentConfig,
  type SegmentKey,
  type TeacherRecord,
  countSegmentSlots,
  countTotalSlots,
  detectOverlaps,
  getAllTeacherLocations,
  getOriginalAvailability,
  getSlotGroup,
  isSlotAllowedOnDay,
  isTeacherModifiedByAdmin,
  teacherSlotMatchesLocation,
} from '../data/schedules';

function formatDateBr(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function makeUniqueSheetName(raw: string, used: Set<string>): string {
  const cleaned = (raw || 'Planilha')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (cleaned || 'Planilha').slice(0, 31);
  let candidate = base;
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${idx++}`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function slugifyFilename(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export'
  );
}

function formatTeacherCellEntry(
  t: TeacherRecord,
  segKey: SegmentKey,
  dayKey: DayKey,
  slotId: string,
  includeLocations = true
): string {
  const group = getSlotGroup(t, segKey, dayKey, slotId);
  const groupTag = group ? ` {${group}}` : '';
  const loc =
    includeLocations && (t.locations ?? []).length
      ? ` [${(t.locations ?? []).join('; ')}]`
      : '';
  return t.subjects
    ? `${t.name}${groupTag} (${t.subjects})${loc}`
    : `${t.name}${groupTag}${loc}`;
}

function buildConsolidatedMatrixRows(
  teachers: TeacherRecord[],
  seg: SegmentConfig
): Array<Record<string, string>> {
  return seg.slots.map((slot) => {
    const row: Record<string, string> = {
      Horário: slot.note ? `${slot.label} (${slot.note})` : slot.label,
    };
    for (const day of DAYS) {
      if (!isSlotAllowedOnDay(slot, day.key)) {
        row[day.label] = '— (Não aplicável)';
        continue;
      }
      const available = teachers.filter(
        (t) =>
          t.segments.includes(seg.key) &&
          (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id)
      );
      row[day.label] =
        available.length > 0
          ? available
              .map((t) => formatTeacherCellEntry(t, seg.key, day.key, slot.id, true))
              .join('\n')
          : '';
    }
    return row;
  });
}

function buildSummaryRows(teachers: TeacherRecord[]): Array<Record<string, string | number>> {
  return teachers.map((t) => {
    const overlaps = detectOverlaps(t.availability, t.segments);
    return {
      Professor: t.name,
      'Disciplina(s)': t.subjects,
      'Local de Aula': (t.locations ?? []).join('; ') || '—',
      'Grupo(s)': (t.groups ?? []).join('; ') || '—',
      Contato: t.contact || '—',
      Segmentos: t.segments.map((s) => SEGMENTS[s].name).join(', '),
      'Horários Infantil': t.segments.includes('infantil')
        ? countSegmentSlots(t.availability, 'infantil')
        : 0,
      'Horários Fund. I': t.segments.includes('fund1')
        ? countSegmentSlots(t.availability, 'fund1')
        : 0,
      'Horários Fund. II': t.segments.includes('fund2')
        ? countSegmentSlots(t.availability, 'fund2')
        : 0,
      'Total de Horários': countTotalSlots(t.availability, t.segments),
      'Ajustado pela Coordenação': isTeacherModifiedByAdmin(t) ? 'Sim' : 'Não',
      'Alertas de Sobreposição': overlaps.length,
      Observações: t.notes || '',
      'Última Atualização': formatDateBr(t.updatedAt),
    };
  });
}

const SUMMARY_COLS = [
  { wch: 28 },
  { wch: 22 },
  { wch: 28 },
  { wch: 18 },
  { wch: 20 },
  { wch: 30 },
  { wch: 16 },
  { wch: 16 },
  { wch: 16 },
  { wch: 16 },
  { wch: 24 },
  { wch: 20 },
  { wch: 36 },
  { wch: 18 },
];

const WEEK_GRID_COLS = [
  { wch: 30 },
  { wch: 28 },
  { wch: 28 },
  { wch: 28 },
  { wch: 28 },
  { wch: 28 },
];

export function exportToExcel(teachers: TeacherRecord[]): void {
  const wb = XLSX.utils.book_new();
  const usedSheets = new Set<string>();

  // Aba 1: Resumo dos Professores
  const summaryRows = buildSummaryRows(teachers);
  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length > 0
      ? summaryRows
      : [{ Aviso: 'Nenhum professor cadastrado até o momento.' }]
  );
  wsSummary['!cols'] = SUMMARY_COLS;
  XLSX.utils.book_append_sheet(
    wb,
    wsSummary,
    makeUniqueSheetName('Resumo Professores', usedSheets)
  );

  // Abas 2, 3 e 4: Grade Consolidada por Segmento
  for (const seg of SEGMENT_LIST) {
    const wsMatrix = XLSX.utils.json_to_sheet(
      buildConsolidatedMatrixRows(teachers, seg)
    );
    wsMatrix['!cols'] = WEEK_GRID_COLS;
    XLSX.utils.book_append_sheet(
      wb,
      wsMatrix,
      makeUniqueSheetName(`Grade ${seg.shortName}`, usedSheets)
    );
  }

  // Aba 5: Base Detalhada (ideal para Tabela Dinâmica)
  const detailRows: Array<Record<string, string>> = [];
  for (const t of teachers) {
    const locStr = (t.locations ?? []).join('; ');
    for (const segKey of t.segments) {
      const seg = SEGMENTS[segKey];
      for (const day of DAYS) {
        const selected = new Set(t.availability[segKey]?.[day.key] ?? []);
        for (const slot of seg.slots) {
          if (selected.has(slot.id)) {
            detailRows.push({
              Professor: t.name,
              Disciplina: t.subjects,
              'Local de Aula': locStr,
              'Grupo / Sigla': getSlotGroup(t, segKey, day.key, slot.id),
              Segmento: seg.name,
              Turno: slot.period === 'tarde' ? 'Tarde' : 'Manhã',
              Dia: day.label,
              Horário: slot.label,
              Observação_Faixa: slot.note || '',
              Observações_Professor: t.notes || '',
              Atualizado_Em: formatDateBr(t.updatedAt),
            });
          }
        }
      }
    }
  }

  const wsDetail = XLSX.utils.json_to_sheet(
    detailRows.length > 0
      ? detailRows
      : [{ Aviso: 'Nenhuma disponibilidade registrada.' }]
  );
  wsDetail['!cols'] = [
    { wch: 26 },
    { wch: 22 },
    { wch: 26 },
    { wch: 15 },
    { wch: 20 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 26 },
    { wch: 34 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(
    wb,
    wsDetail,
    makeUniqueSheetName('Base Detalhada', usedSheets)
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `disponibilidade-professores-${dateTag}.xlsx`);
}

/** Exportar Excel por Grade (Consolidada por segmento) */
export function exportExcelByGrid(
  teachers: TeacherRecord[],
  options?: { segmentKey?: SegmentKey }
): void {
  const wb = XLSX.utils.book_new();
  const usedSheets = new Set<string>();
  const targetSegments = options?.segmentKey
    ? [SEGMENTS[options.segmentKey]]
    : SEGMENT_LIST;

  for (const seg of targetSegments) {
    const segTeachers = teachers.filter((t) => t.segments.includes(seg.key));
    const aoa: string[][] = [
      [`GRADE CONSOLIDADA — ${seg.name.toUpperCase()}`],
      [
        `Professores exibidos: ${segTeachers.length}`,
        `Exportado em: ${formatDateBr(new Date().toISOString())}`,
      ],
      [],
      ['Horário', ...DAYS.map((d) => d.label)],
    ];

    for (const slot of seg.slots) {
      const slotLabel = slot.note ? `${slot.label} (${slot.note})` : slot.label;
      const row: string[] = [slotLabel];
      for (const day of DAYS) {
        if (!isSlotAllowedOnDay(slot, day.key)) {
          row.push('— (Só quarta)');
          continue;
        }
        const available = segTeachers.filter((t) =>
          (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id)
        );
        row.push(
          available.length > 0
            ? available
                .map((t) => formatTeacherCellEntry(t, seg.key, day.key, slot.id, true))
                .join('\n')
            : ''
        );
      }
      aoa.push(row);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = WEEK_GRID_COLS;
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      makeUniqueSheetName(`Grade ${seg.shortName}`, usedSheets)
    );
  }

  // Aba extra com totalização de aulas por dia/horário
  const statsRows: Array<Record<string, string | number>> = [];
  for (const seg of targetSegments) {
    const segTeachers = teachers.filter((t) => t.segments.includes(seg.key));
    for (const slot of seg.slots) {
      const row: Record<string, string | number> = {
        Segmento: seg.shortName,
        Horário: slot.note ? `${slot.label} (${slot.note})` : slot.label,
      };
      let rowTotal = 0;
      for (const day of DAYS) {
        if (!isSlotAllowedOnDay(slot, day.key)) {
          row[day.short] = '—';
        } else {
          const count = segTeachers.filter((t) =>
            (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id)
          ).length;
          row[day.short] = count;
          rowTotal += count;
        }
      }
      row['Total Aulas'] = rowTotal;
      statsRows.push(row);
    }
  }
  const wsStats = XLSX.utils.json_to_sheet(statsRows);
  wsStats['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(
    wb,
    wsStats,
    makeUniqueSheetName('Resumo por Horário', usedSheets)
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  const suffix = options?.segmentKey
    ? slugifyFilename(SEGMENTS[options.segmentKey].shortName)
    : 'todas';
  XLSX.writeFile(wb, `grade-por-segmento-${suffix}-${dateTag}.xlsx`);
}

/** Exportar Excel por Professor (uma aba individual por professor com sua grade semanal) */
export function exportExcelByTeacher(
  teachers: TeacherRecord[],
  options?: { teacherId?: string }
): void {
  const wb = XLSX.utils.book_new();
  const usedSheets = new Set<string>();

  const targetTeachers = (
    options?.teacherId
      ? teachers.filter((t) => t.id === options.teacherId)
      : [...teachers]
  ).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  if (!options?.teacherId) {
    const summaryRows = buildSummaryRows(targetTeachers);
    const wsSummary = XLSX.utils.json_to_sheet(
      summaryRows.length > 0
        ? summaryRows
        : [{ Aviso: 'Nenhum professor cadastrado até o momento.' }]
    );
    wsSummary['!cols'] = SUMMARY_COLS;
    XLSX.utils.book_append_sheet(
      wb,
      wsSummary,
      makeUniqueSheetName('Resumo Professores', usedSheets)
    );
  }

  for (const t of targetTeachers) {
    const origAv = getOriginalAvailability(t);
    const segKeys = SEGMENT_LIST.filter(
      (seg) =>
        t.segments.includes(seg.key) ||
        DAYS.some(
          (d) =>
            (t.availability[seg.key]?.[d.key]?.length ?? 0) > 0 ||
            (origAv[seg.key]?.[d.key]?.length ?? 0) > 0
        )
    );

    const aoa: string[][] = [
      ['HORÁRIO INDIVIDUAL DO PROFESSOR'],
      ['Professor', t.name],
      ['Disciplina(s)', t.subjects || '—'],
      ['Local(is) de Aula', (t.locations ?? []).join('; ') || 'Sem local definido'],
      ['Grupo(s) Padrão', (t.groups ?? []).join('; ') || '—'],
      ['Total de Aulas', String(countTotalSlots(t.availability, t.segments))],
      ['Contato', t.contact || '—'],
      ['Observações', t.notes || '—'],
      [],
    ];

    if (segKeys.length === 0) {
      aoa.push(['Nenhum segmento ou horário marcado para este professor.']);
    }

    for (const seg of segKeys) {
      aoa.push([`${seg.name.toUpperCase()} (${countSegmentSlots(t.availability, seg.key)} aulas)`]);
      aoa.push(['Horário', ...DAYS.map((d) => d.label)]);
      for (const slot of seg.slots) {
        const label = slot.note ? `${slot.label} (${slot.note})` : slot.label;
        const row: string[] = [label];
        for (const day of DAYS) {
          if (!isSlotAllowedOnDay(slot, day.key)) {
            row.push('— (Só quarta)');
            continue;
          }
          const has = (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id);
          if (!has) {
            row.push('');
          } else {
            const grp = getSlotGroup(t, seg.key, day.key, slot.id);
            const locs = (t.locations ?? []).join(', ');
            const parts = ['AULA'];
            if (grp) parts.push(`[${grp}]`);
            if (locs) parts.push(`• ${locs}`);
            row.push(parts.join(' '));
          }
        }
        aoa.push(row);
      }
      aoa.push([]);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 28 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      makeUniqueSheetName(t.name, usedSheets)
    );
  }

  if (targetTeachers.length === 0) {
    const wsEmpty = XLSX.utils.json_to_sheet([
      { Aviso: 'Nenhum professor encontrado para exportar.' },
    ]);
    XLSX.utils.book_append_sheet(wb, wsEmpty, 'Aviso');
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename =
    options?.teacherId && targetTeachers.length === 1
      ? `grade-professor-${slugifyFilename(targetTeachers[0].name)}-${dateTag}.xlsx`
      : `grade-por-professor-${dateTag}.xlsx`;
  XLSX.writeFile(wb, filename);
}

/** Exportar Excel por Local (uma aba por local de aula inserindo todos os professores) */
export function exportExcelByLocation(
  teachers: TeacherRecord[],
  allAvailableLocationTags: string[],
  options?: {
    locationTag?: string;
    segmentKey?: SegmentKey | 'all';
    mergeSegments?: boolean;
    mergedByLocation?: Record<string, boolean>;
  }
): void {
  const wb = XLSX.utils.book_new();
  const usedSheets = new Set<string>();

  const groups: Array<{
    key: string;
    label: string;
    isUnassigned: boolean;
    teachers: TeacherRecord[];
    totalSlots: number;
  }> = [];

  for (const tag of allAvailableLocationTags) {
    const low = tag.toLowerCase();
    const matched = teachers
      .filter((t) =>
        getAllTeacherLocations(t).some((l) => l.toLowerCase() === low)
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const totalSlots = matched.reduce((sum, t) => {
      let c = 0;
      for (const segKey of t.segments) {
        for (const day of DAYS) {
          for (const slotId of t.availability[segKey]?.[day.key] ?? []) {
            if (teacherSlotMatchesLocation(t, tag, segKey, day.key, slotId)) {
              c += 1;
            }
          }
        }
      }
      return sum + c;
    }, 0);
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
      if ((t.locations ?? []).length === 0) return true;
      return t.segments.some((segKey) =>
        DAYS.some((day) =>
          (t.availability[segKey]?.[day.key] ?? []).some((slotId) =>
            teacherSlotMatchesLocation(t, '__none__', segKey, day.key, slotId)
          )
        )
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (noLocTeachers.length > 0) {
    groups.push({
      key: '__none__',
      label: 'Sem local definido',
      isUnassigned: true,
      teachers: noLocTeachers,
      totalSlots: noLocTeachers.reduce((sum, t) => {
        let c = 0;
        for (const segKey of t.segments) {
          for (const day of DAYS) {
            for (const slotId of t.availability[segKey]?.[day.key] ?? []) {
              if (
                teacherSlotMatchesLocation(t, '__none__', segKey, day.key, slotId)
              ) {
                c += 1;
              }
            }
          }
        }
        return sum + c;
      }, 0),
    });
  }

  const filterLoc = options?.locationTag;
  const targetGroups =
    filterLoc && filterLoc !== 'all'
      ? groups.filter((g) => g.key.toLowerCase() === filterLoc.toLowerCase())
      : groups.filter((g) => g.teachers.length > 0);

  const finalGroups =
    targetGroups.length > 0 ? targetGroups : groups.slice(0, 1);

  const segmentsToExport =
    options?.segmentKey && options.segmentKey !== 'all'
      ? [SEGMENTS[options.segmentKey]]
      : SEGMENT_LIST;

  function hasRoomSlotConflict(
    groupTeachers: TeacherRecord[],
    locKey: string,
    isUnassigned: boolean,
    segKey: SegmentKey,
    dayKey: DayKey,
    slotId: string,
    slotStart: number,
    slotEnd: number,
    inSlot: TeacherRecord[]
  ): boolean {
    if (isUnassigned) return false;
    if (inSlot.length > 1) return true;
    return groupTeachers.some((t) =>
      SEGMENT_LIST.some((otherSeg) =>
        (t.availability[otherSeg.key]?.[dayKey] ?? []).some((id) => {
          if (otherSeg.key === segKey && id === slotId) return false;
          if (!teacherSlotMatchesLocation(t, locKey, otherSeg.key, dayKey, id)) {
            return false;
          }
          const otherSlot = otherSeg.slots.find((s) => s.id === id);
          if (!otherSlot) return false;
          return (
            otherSlot.startMinutes < slotEnd &&
            slotStart < otherSlot.endMinutes &&
            !inSlot.some((it) => it.id === t.id)
          );
        })
      )
    );
  }

  // Aba resumo dos locais (quando exporta todos os locais)
  if (!filterLoc || filterLoc === 'all') {
    const overviewRows = finalGroups.map((g) => ({
      'Local de Aula': g.label,
      'Qtd. Professores': g.teachers.length,
      'Total de Aulas': g.totalSlots,
      Professores:
        g.teachers
          .map((t) => {
            const grp = (t.groups ?? []).join(', ');
            return grp ? `${t.name} [${grp}]` : t.name;
          })
          .join('; ') || '—',
    }));
    const wsOverview = XLSX.utils.json_to_sheet(
      overviewRows.length > 0
        ? overviewRows
        : [{ Aviso: 'Nenhum local com professores vinculados.' }]
    );
    wsOverview['!cols'] = [
      { wch: 32 },
      { wch: 18 },
      { wch: 16 },
      { wch: 64 },
    ];
    XLSX.utils.book_append_sheet(
      wb,
      wsOverview,
      makeUniqueSheetName('Resumo por Local', usedSheets)
    );
  }

  for (const g of finalGroups) {
    const isMergedForLoc =
      options?.mergedByLocation?.[g.key.toLowerCase()] ??
      Boolean(options?.mergeSegments);

    const aoa: string[][] = [
      [`HORÁRIOS POR LOCAL — ${g.label.toUpperCase()}`],
      [
        'Professores vinculados',
        g.teachers.map((t) => `${t.name} (${t.subjects})`).join('; ') || 'Nenhum',
      ],
      [
        'Total de Aulas',
        String(g.totalSlots),
        isMergedForLoc ? 'Modo: Todos os segmentos unidos' : 'Modo: Por segmento',
      ],
      [],
    ];

    if (isMergedForLoc) {
      const unifiedRows = SEGMENT_LIST.flatMap((seg) =>
        seg.slots
          .filter((slot) =>
            DAYS.some((day) =>
              g.teachers.some(
                (t) =>
                  (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id) &&
                  teacherSlotMatchesLocation(t, g.key, seg.key, day.key, slot.id)
              )
            )
          )
          .map((slot) => ({ seg, slot }))
      ).sort(
        (a, b) =>
          a.slot.startMinutes - b.slot.startMinutes ||
          a.slot.endMinutes - b.slot.endMinutes
      );

      if (unifiedRows.length > 0) {
        aoa.push(['TODOS OS SEGMENTOS UNIDOS (ORDEM CRONOLÓGICA)']);
        aoa.push(['Horário / Segmento', ...DAYS.map((d) => d.label)]);
        for (const { seg, slot } of unifiedRows) {
          const baseLabel = `${slot.label} • ${seg.shortName}`;
          const label = slot.note ? `${baseLabel} (${slot.note})` : baseLabel;
          const row: string[] = [label];

          for (const day of DAYS) {
            if (!isSlotAllowedOnDay(slot, day.key)) {
              row.push('— (Só quarta)');
              continue;
            }
            const inSlot = g.teachers.filter(
              (t) =>
                (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id) &&
                teacherSlotMatchesLocation(t, g.key, seg.key, day.key, slot.id)
            );
            if (inSlot.length === 0) {
              row.push('');
              continue;
            }
            const isConflict = hasRoomSlotConflict(
              g.teachers,
              g.key,
              g.isUnassigned,
              seg.key,
              day.key,
              slot.id,
              slot.startMinutes,
              slot.endMinutes,
              inSlot
            );
            const entries = inSlot.map((t) =>
              formatTeacherCellEntry(t, seg.key, day.key, slot.id, false)
            );
            row.push(
              isConflict ? `⚠ CONFLITO\n${entries.join('\n')}` : entries.join('\n')
            );
          }
          aoa.push(row);
        }
        aoa.push([]);
      }
    } else {
      for (const seg of segmentsToExport) {
        const occupiedSlots = seg.slots.filter((slot) =>
          DAYS.some((day) =>
            g.teachers.some(
              (t) =>
                (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id) &&
                teacherSlotMatchesLocation(t, g.key, seg.key, day.key, slot.id)
            )
          )
        );

        if (occupiedSlots.length === 0) continue;

        aoa.push([seg.name.toUpperCase()]);
        aoa.push(['Horário', ...DAYS.map((d) => d.label)]);

        for (const slot of occupiedSlots) {
          const label = slot.note ? `${slot.label} (${slot.note})` : slot.label;
          const row: string[] = [label];

          for (const day of DAYS) {
            if (!isSlotAllowedOnDay(slot, day.key)) {
              row.push('— (Só quarta)');
              continue;
            }
            const inSlot = g.teachers.filter(
              (t) =>
                (t.availability[seg.key]?.[day.key] ?? []).includes(slot.id) &&
                teacherSlotMatchesLocation(t, g.key, seg.key, day.key, slot.id)
            );
            if (inSlot.length === 0) {
              row.push('');
              continue;
            }

            const isConflict = hasRoomSlotConflict(
              g.teachers,
              g.key,
              g.isUnassigned,
              seg.key,
              day.key,
              slot.id,
              slot.startMinutes,
              slot.endMinutes,
              inSlot
            );
            const entries = inSlot.map((t) =>
              formatTeacherCellEntry(t, seg.key, day.key, slot.id, false)
            );
            row.push(
              isConflict ? `⚠ CONFLITO\n${entries.join('\n')}` : entries.join('\n')
            );
          }
          aoa.push(row);
        }

        aoa.push([]);
      }
    }

    if (aoa.length <= 4) {
      aoa.push(['Nenhuma aula marcada para este local nos filtros selecionados.']);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = WEEK_GRID_COLS;
    XLSX.utils.book_append_sheet(
      wb,
      ws,
      makeUniqueSheetName(g.label, usedSheets)
    );
  }

  if (finalGroups.length === 0) {
    const wsEmpty = XLSX.utils.json_to_sheet([
      { Aviso: 'Nenhum local com professores vinculados.' },
    ]);
    XLSX.utils.book_append_sheet(wb, wsEmpty, 'Aviso');
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename =
    filterLoc && filterLoc !== 'all'
      ? `grade-local-${slugifyFilename(finalGroups[0]?.label ?? filterLoc)}-${dateTag}.xlsx`
      : `grade-por-local-${dateTag}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export function exportToCsv(teachers: TeacherRecord[]): void {
  const headers = [
    'Professor',
    'Disciplina',
    'Local de Aula',
    'Grupo / Sigla',
    'Contato',
    'Segmento',
    'Turno',
    'Dia',
    'Horário',
    'Observação da Faixa',
    'Observações do Professor',
    'Atualizado em',
  ];

  const escapeCsv = (value: string) => {
    const clean = (value ?? '').replace(/\r?\n/g, ' ');
    if (clean.includes(';') || clean.includes('"')) {
      return `"${clean.replace(/"/g, '""')}"`;
    }
    return clean;
  };

  const lines: string[] = [headers.join(';')];

  for (const t of teachers) {
    const locStr = (t.locations ?? []).join(', ');
    for (const segKey of t.segments) {
      const seg = SEGMENTS[segKey];
      for (const day of DAYS) {
        const selected = new Set(t.availability[segKey]?.[day.key] ?? []);
        for (const slot of seg.slots) {
          if (selected.has(slot.id)) {
            lines.push(
              [
                t.name,
                t.subjects,
                locStr,
                getSlotGroup(t, segKey, day.key, slot.id),
                t.contact,
                seg.name,
                slot.period === 'tarde' ? 'Tarde' : 'Manhã',
                day.label,
                slot.label,
                slot.note || '',
                t.notes,
                formatDateBr(t.updatedAt),
              ]
                .map(escapeCsv)
                .join(';')
            );
          }
        }
      }
    }
  }

  // UTF-8 BOM para acentuação correta no Excel em português
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `disponibilidade-professores-${dateTag}.csv`);
}

export function exportToJsonBackup(teachers: TeacherRecord[]): void {
  const payload = {
    app: 'GradeDocente',
    version: 1,
    exportedAt: new Date().toISOString(),
    teachers,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `backup-disponibilidades-${dateTag}.json`);
}
