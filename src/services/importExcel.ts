import * as XLSX from 'xlsx';
import {
  DAYS,
  DEFAULT_LOCATION_TAGS,
  SEGMENTS,
  SEGMENT_LIST,
  type AvailabilityMap,
  type DayKey,
  type SegmentKey,
  type SlotGroupMap,
  type TeacherRecord,
  countTotalSlots,
  createEmptyAvailability,
  isSlotAllowedOnDay,
  makeSlotGroupKey,
  normalizeAvailability,
  normalizeSlotGroups,
} from '../data/schedules';

export type ExcelFormatType = 'teacher_grid' | 'tabular' | 'matrix' | 'empty';

export interface ParsedExcelResult {
  teachers: Array<{
    name: string;
    subjects: string;
    contact: string;
    notes: string;
    locations: string[];
    segments: SegmentKey[];
    availability: AvailabilityMap;
    slotGroups: SlotGroupMap;
    totalSlots: number;
  }>;
  warnings: string[];
  formatDetected: ExcelFormatType;
}

function norm(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function parseSegment(raw: unknown): SegmentKey | null {
  const s = norm(raw);
  if (!s) return null;
  if (s.includes('infantil') || s === 'ei' || s === 'ed infantil') return 'infantil';
  if (
    s.includes('fund ii') ||
    s.includes('fund. ii') ||
    s.includes('fundamental ii') ||
    s.includes('fund 2') ||
    s.includes('fund. 2') ||
    s.includes('fundamental 2') ||
    s === 'ef2' ||
    s === 'ef ii'
  ) {
    return 'fund2';
  }
  if (
    s.includes('fund i') ||
    s.includes('fund. i') ||
    s.includes('fundamental i') ||
    s.includes('fund 1') ||
    s.includes('fund. 1') ||
    s.includes('fundamental 1') ||
    s === 'ef1' ||
    s === 'ef i'
  ) {
    return 'fund1';
  }
  return null;
}

function parseDay(raw: unknown): DayKey | null {
  const s = norm(raw);
  if (!s) return null;
  if (s.startsWith('seg') || s === '2' || s === '2a' || s === '2ª') return 'seg';
  if (s.startsWith('ter') || s === '3' || s === '3a' || s === '3ª') return 'ter';
  if (s.startsWith('qua') || s === '4' || s === '4a' || s === '4ª') return 'qua';
  if (s.startsWith('qui') || s === '5' || s === '5a' || s === '5ª') return 'qui';
  if (s.startsWith('sex') || s === '6' || s === '6a' || s === '6ª') return 'sex';
  return null;
}

function extractTimePair(raw: unknown): { start: string; end: string } | null {
  const text = String(raw ?? '').trim();
  const matches = text.match(/(\d{1,2})[:h](\d{2})/gi);
  if (!matches || matches.length < 2) return null;

  const formatPart = (part: string) => {
    const [h, m] = part.replace(/h/i, ':').split(':');
    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
  };

  return {
    start: formatPart(matches[0]),
    end: formatPart(matches[1]),
  };
}

function findSlotMatch(
  rawTime: unknown,
  preferredSegment: SegmentKey | null
): { segment: SegmentKey; slotId: string; label: string } | null {
  const pair = extractTimePair(rawTime);
  if (!pair) return null;

  const searchOrder: SegmentKey[] = preferredSegment
    ? [preferredSegment]
    : ['infantil', 'fund1', 'fund2'];

  for (const segKey of searchOrder) {
    const slot = SEGMENTS[segKey].slots.find(
      (s) => s.start === pair.start && s.end === pair.end
    );
    if (slot) {
      return { segment: segKey, slotId: slot.id, label: slot.label };
    }
  }
  return null;
}

function findHeaderKey(
  headers: string[],
  aliases: string[]
): string | undefined {
  return headers.find((h) => {
    const n = norm(h).replace(/[^a-z0-9]/g, '');
    return aliases.some((a) => n === a || n.includes(a));
  });
}

function splitNameAndSubject(rawEntry: string): {
  name: string;
  subjects: string;
  locations: string[];
  groupSigla: string;
} {
  let clean = rawEntry.trim();
  const locations: string[] = [];
  let groupSigla = '';

  const bracketMatch = clean.match(/\s*\[([^\]]+)\]\s*$/);
  if (bracketMatch) {
    for (const part of bracketMatch[1].split(';')) {
      const trimmed = part.trim();
      if (trimmed) locations.push(trimmed);
    }
    clean = clean.slice(0, bracketMatch.index).trim();
  }

  let subjects = '';
  const parenMatch = clean.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    clean = parenMatch[1].trim();
    subjects = parenMatch[2].trim();
  } else {
    const dashMatch = clean.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashMatch) {
      clean = dashMatch[1].trim();
      subjects = dashMatch[2].trim();
    }
  }

  const braceMatch = clean.match(/\s*\{([^}]+)\}\s*$/);
  if (braceMatch) {
    groupSigla = braceMatch[1].trim();
    clean = clean.slice(0, braceMatch.index).trim();
  }

  return { name: clean, subjects, locations, groupSigla };
}

function parseLocationsCell(raw: unknown): string[] {
  const str = String(raw ?? '').trim();
  if (!str || str === '—' || str === '-') return [];
  return str
    .split(/[;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface TeacherAccumulator {
  name: string;
  subjects: Set<string>;
  locations: Set<string>;
  contact: string;
  notes: string;
  segments: Set<SegmentKey>;
  availability: AvailabilityMap;
  slotGroups: SlotGroupMap;
}

function getOrCreateAcc(
  map: Map<string, TeacherAccumulator>,
  name: string
): TeacherAccumulator {
  const key = norm(name);
  let acc = map.get(key);
  if (!acc) {
    acc = {
      name: name.trim().replace(/\s+/g, ' '),
      subjects: new Set<string>(),
      locations: new Set<string>(),
      contact: '',
      notes: '',
      segments: new Set<SegmentKey>(),
      availability: createEmptyAvailability(),
      slotGroups: {},
    };
    map.set(key, acc);
  }
  return acc;
}

function mergeMetadataFromSummarySheet(
  wb: XLSX.WorkBook,
  map: Map<string, TeacherAccumulator>
): void {
  const summaryName = wb.SheetNames.find((n) => {
    const low = norm(n);
    return low.includes('resumo') || low.includes('professores');
  });
  if (!summaryName) return;

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wb.Sheets[summaryName],
    { defval: '' }
  );
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const colName = findHeaderKey(headers, ['professor', 'nome', 'docente']);
  const colSubject = findHeaderKey(headers, ['disciplina', 'materia', 'area']);
  const colLocation = findHeaderKey(headers, ['local', 'sala', 'espaco', 'tag']);
  const colContact = findHeaderKey(headers, ['contato', 'telefone', 'whatsapp', 'email']);
  const colNotes = findHeaderKey(headers, ['observac', 'obs', 'nota']);

  if (!colName) return;

  for (const row of rows) {
    const nameVal = String(row[colName] ?? '').trim();
    if (!nameVal) continue;
    const key = norm(nameVal);
    const acc = map.get(key);
    if (!acc) continue;

    if (colSubject) {
      const subj = String(row[colSubject] ?? '').trim();
      if (subj) acc.subjects.add(subj);
    }
    if (colLocation) {
      for (const loc of parseLocationsCell(row[colLocation])) {
        acc.locations.add(loc);
      }
    }
    if (colContact && !acc.contact) {
      const c = String(row[colContact] ?? '').trim();
      if (c && c !== '—' && c !== '-') acc.contact = c;
    }
    if (colNotes && !acc.notes) {
      const n = String(row[colNotes] ?? '').trim();
      if (n) acc.notes = n;
    }
  }
}

function isHelperOrExampleSheet(sheetName: string): boolean {
  const low = norm(sheetName);
  return (
    low.includes('exemplo') ||
    low.includes('instruc') ||
    low.includes('horarios padrao') ||
    low.includes('locais e instruc')
  );
}

function isGenericSheetName(sheetName: string): boolean {
  const low = norm(sheetName);
  return (
    !low ||
    low.includes('grade') ||
    low.includes('planilha') ||
    low.includes('sheet') ||
    low.includes('horario') ||
    low.includes('disponibilidade') ||
    low.includes('aula') ||
    low.includes('infantil') ||
    low.includes('fundamental') ||
    low.includes('fund')
  );
}

function isNegativeOrEmptyMark(raw: unknown): boolean {
  const str = String(raw ?? '').trim();
  if (!str) return true;
  const n = norm(str);
  return (
    !n ||
    n === '-' ||
    n === '—' ||
    n === '–' ||
    n === 'n/a' ||
    n === 'na' ||
    n === 'nao' ||
    n === 'n' ||
    n === '0' ||
    n === 'false' ||
    n === 'livre' ||
    n === 'vago' ||
    n === 'sem aula' ||
    n === 'folga' ||
    n === 'janela' ||
    n.includes('nao aplicavel') ||
    n.includes('so quarta')
  );
}

function isShortClassMarker(raw: unknown): boolean {
  const n = norm(raw);
  if (!n) return false;
  return (
    n === 'x' ||
    n === 'xx' ||
    n === 'sim' ||
    n === 's' ||
    n === 'ok' ||
    n === '1' ||
    n === 'aula' ||
    n === 'da aula' ||
    n === 'dar aula' ||
    n === 'sim (aula)' ||
    n === 'marcado' ||
    n === 'ocupado' ||
    n === '✓' ||
    n === '✔' ||
    n === '•'
  );
}

function cleanMetadataValue(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || s === '—' || s === '-') return '';
  if (/^\[.*\]$/.test(s)) return '';
  return s;
}

function readRowMetaValue(row: unknown[], labelColIdx: number): string {
  for (let c = labelColIdx + 1; c < row.length; c++) {
    const val = cleanMetadataValue(row[c]);
    if (!val) continue;
    // Ignora dicas entre parênteses (ex.: "(Opcional — separe vários locais com ;)")
    if (val.startsWith('(') && val.endsWith(')')) continue;
    return val;
  }
  return '';
}

function cleanFileNameAsTeacher(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/^modelo[-_\s]*(grade[-_\s]*aulas[-_\s]*|disponibilidade[-_\s]*)?(professor(es)?)?[-_\s]*/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isIgnoredGridLabel(raw: unknown): boolean {
  const n = norm(raw);
  if (!n) return true;
  return (
    n.startsWith('turno') ||
    n.startsWith('manha') ||
    n.startsWith('tarde') ||
    n.startsWith('grade de aulas') ||
    n.startsWith('como preencher') ||
    n.startsWith('instruc') ||
    n.startsWith('observac') ||
    n.startsWith('professor') ||
    n.startsWith('docente') ||
    n.startsWith('disciplina') ||
    n.startsWith('materia') ||
    n.startsWith('local') ||
    n.startsWith('sala') ||
    n.startsWith('contato') ||
    n.startsWith('telefone') ||
    n.startsWith('email') ||
    n.startsWith('e-mail') ||
    n.startsWith('whatsapp') ||
    n.startsWith('horario') ||
    n.startsWith('faixa')
  );
}

interface ParsedGridSheetInfo {
  sheetName: string;
  hasTeacherMetaRow: boolean;
  teacherName: string;
  subjects: string;
  locations: string[];
  contact: string;
  notes: string;
  gridMarks: Array<{
    segment: SegmentKey;
    day: DayKey;
    slotId: string;
    rawMark: string;
  }>;
  warnings: string[];
  hasGridHeader: boolean;
}

function inspectTeacherGridSheet(
  sheet: XLSX.WorkSheet,
  sheetName: string
): ParsedGridSheetInfo {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
  });

  let hasTeacherMetaRow = false;
  let teacherName = '';
  let subjects = '';
  let locations: string[] = [];
  let contact = '';
  let notes = '';

  let hasGridHeader = false;
  let currentSegment: SegmentKey | null = parseSegment(sheetName);
  let colTimeIdx = 0;
  let dayColumns: Array<{ colIdx: number; day: DayKey }> = [];

  const gridMarks: ParsedGridSheetInfo['gridMarks'] = [];
  const warnings: string[] = [];

  for (let r = 0; r < rows.length; r++) {
    const row = Array.isArray(rows[r]) ? rows[r] : [];
    if (row.every((cell) => !String(cell ?? '').trim())) continue;

    // Detecta cabeçalho de tabela (linha com Horário + dias da semana)
    const foundDays: Array<{ colIdx: number; day: DayKey }> = [];
    let foundTimeCol = -1;

    for (let c = 0; c < row.length; c++) {
      const cellNorm = norm(row[c]).replace(/[^a-z0-9]/g, '');
      if (
        foundTimeCol === -1 &&
        (cellNorm === 'horario' ||
          cellNorm === 'horarios' ||
          cellNorm === 'faixa' ||
          cellNorm === 'faixahoraria' ||
          cellNorm === 'hora')
      ) {
        foundTimeCol = c;
      }
      const parsedDay = parseDay(row[c]);
      if (parsedDay) {
        foundDays.push({ colIdx: c, day: parsedDay });
      }
    }

    if (foundDays.length >= 2) {
      hasGridHeader = true;
      colTimeIdx = foundTimeCol !== -1 ? foundTimeCol : 0;
      dayColumns = foundDays;
      continue;
    }

    // Antes (ou fora) dos horários, lê metadados do professor (Professor:, Disciplina:, Local de Aula:, etc.)
    const firstNonEmptyIdx = row.findIndex((c) => Boolean(String(c ?? '').trim()));
    if (firstNonEmptyIdx !== -1) {
      const labelRaw = String(row[firstNonEmptyIdx] ?? '').trim();
      const labelClean = norm(labelRaw).replace(/[:\s]+$/g, '');

      // Verifica se é cabeçalho de segmento (ex.: "EDUCAÇÃO INFANTIL", "FUNDAMENTAL I", "FUNDAMENTAL II")
      const rowHasTimePair = Boolean(extractTimePair(row[colTimeIdx] ?? row[firstNonEmptyIdx]));
      const segDetected = !rowHasTimePair ? parseSegment(labelRaw) : null;
      if (
        segDetected &&
        (labelClean === 'educacao infantil' ||
          labelClean === 'infantil' ||
          labelClean === 'fundamental i' ||
          labelClean === 'fund i' ||
          labelClean === 'fund. i' ||
          labelClean === 'fundamental 1' ||
          labelClean === 'fundamental ii' ||
          labelClean === 'fund ii' ||
          labelClean === 'fund. ii' ||
          labelClean === 'fundamental 2' ||
          labelClean.startsWith('educacao infantil') ||
          labelClean.startsWith('fundamental i') ||
          labelClean.startsWith('fundamental ii'))
      ) {
        currentSegment = segDetected;
        continue;
      }

      if (
        labelClean === 'professor' ||
        labelClean === 'professor(a)' ||
        labelClean === 'nome do professor' ||
        labelClean === 'nome do(a) professor(a)' ||
        labelClean === 'docente' ||
        labelClean === 'nome'
      ) {
        hasTeacherMetaRow = true;
        const val = readRowMetaValue(row, firstNonEmptyIdx);
        if (val) teacherName = val;
        continue;
      }

      if (
        labelClean === 'disciplina' ||
        labelClean === 'disciplina(s)' ||
        labelClean === 'disciplina / area' ||
        labelClean === 'materia' ||
        labelClean === 'area'
      ) {
        const val = readRowMetaValue(row, firstNonEmptyIdx);
        if (val) subjects = val;
        continue;
      }

      if (
        labelClean === 'local de aula' ||
        labelClean === 'local' ||
        labelClean === 'locais de aula' ||
        labelClean === 'sala' ||
        labelClean === 'espaco'
      ) {
        const val = readRowMetaValue(row, firstNonEmptyIdx);
        if (val) locations = parseLocationsCell(val);
        continue;
      }

      if (
        labelClean === 'contato' ||
        labelClean === 'telefone' ||
        labelClean === 'whatsapp' ||
        labelClean === 'email' ||
        labelClean === 'e-mail'
      ) {
        const val = readRowMetaValue(row, firstNonEmptyIdx);
        if (val) contact = val;
        continue;
      }

      if (
        labelClean === 'observacoes' ||
        labelClean === 'observacao' ||
        labelClean === 'obs'
      ) {
        const val = readRowMetaValue(row, firstNonEmptyIdx);
        if (val) notes = val;
        continue;
      }
    }

    if (!hasGridHeader || dayColumns.length === 0) continue;

    const rawTime = row[colTimeIdx];
    const rawTimeStr = String(rawTime ?? '').trim();
    if (!rawTimeStr || isIgnoredGridLabel(rawTimeStr)) continue;

    const slotMatch = findSlotMatch(rawTimeStr, currentSegment);
    if (!slotMatch) {
      if (extractTimePair(rawTimeStr)) {
        warnings.push(
          `Aba "${sheetName}" linha ${r + 1}: horário "${rawTimeStr}" não pertence ao padrão${currentSegment ? ` de ${SEGMENTS[currentSegment].shortName}` : ''}.`
        );
      }
      continue;
    }

    const slotObj = SEGMENTS[slotMatch.segment].slots.find(
      (s) => s.id === slotMatch.slotId
    )!;

    for (const { colIdx, day } of dayColumns) {
      const cellVal = String(row[colIdx] ?? '').trim();
      if (isNegativeOrEmptyMark(cellVal)) continue;

      if (!isSlotAllowedOnDay(slotObj, day)) {
        warnings.push(
          `Aba "${sheetName}" (${slotObj.label} em ${DAYS.find((d) => d.key === day)?.short ?? day}): ignorado pois Dia de Dobra é só quarta-feira.`
        );
        continue;
      }

      gridMarks.push({
        segment: slotMatch.segment,
        day,
        slotId: slotMatch.slotId,
        rawMark: cellVal,
      });
    }
  }

  return {
    sheetName,
    hasTeacherMetaRow,
    teacherName,
    subjects,
    locations,
    contact,
    notes,
    gridMarks,
    warnings,
    hasGridHeader,
  };
}

function tryParseTeacherGridWorkbook(
  wb: XLSX.WorkBook,
  fileName: string
): ParsedExcelResult | null {
  const candidateSheets = wb.SheetNames.filter((name) => !isHelperOrExampleSheet(name));
  if (candidateSheets.length === 0) return null;

  const inspected = candidateSheets.map((name) =>
    inspectTeacherGridSheet(wb.Sheets[name], name)
  );

  // Determina se o arquivo é do formato "Grade individual do professor (marcando X nas aulas)"
  const teacherGridSheets = inspected.filter((info) => {
    if (!info.hasGridHeader) return false;
    if (info.hasTeacherMetaRow) return true;
    // Mesmo sem linha "Professor:", se todas as marcações forem marcadores curtos (X, Sim, Aula, 1, ✓), é grade individual
    if (
      info.gridMarks.length > 0 &&
      info.gridMarks.every((m) => isShortClassMarker(m.rawMark))
    ) {
      return true;
    }
    return false;
  });

  if (teacherGridSheets.length === 0) return null;

  const warnings: string[] = [];
  const accMap = new Map<string, TeacherAccumulator>();

  // Nome de fallback se um professor dividiu sua grade em várias abas e só colocou o nome na 1ª aba
  const firstNamedMeta = teacherGridSheets.find((s) => s.teacherName)?.teacherName || '';
  const fallbackFromFile = cleanFileNameAsTeacher(fileName);

  for (const info of teacherGridSheets) {
    warnings.push(...info.warnings);

    if (info.gridMarks.length === 0) {
      if (info.teacherName) {
        warnings.push(
          `Aba "${info.sheetName}" (${info.teacherName}): nenhum horário marcado com X foi encontrado.`
        );
      } else if (teacherGridSheets.length === 1) {
        warnings.push(
          `Aba "${info.sheetName}": nenhum horário marcado com X foi encontrado. Preencha o nome do professor e marque com X os horários em que ele dá aula.`
        );
      }
      continue;
    }

    let resolvedName = info.teacherName;
    if (!resolvedName) {
      if (!isGenericSheetName(info.sheetName)) {
        resolvedName = info.sheetName.trim();
      } else if (firstNamedMeta) {
        resolvedName = firstNamedMeta;
      } else if (fallbackFromFile) {
        resolvedName = fallbackFromFile;
        warnings.push(
          `Aba "${info.sheetName}": campo "Professor:" estava vazio; usado o nome do arquivo ("${resolvedName}").`
        );
      } else {
        warnings.push(
          `Aba "${info.sheetName}": horários marcados com X encontrados, mas faltou preencher o campo "Professor:".`
        );
        continue;
      }
    }

    const acc = getOrCreateAcc(accMap, resolvedName);
    if (info.subjects) acc.subjects.add(info.subjects);
    for (const loc of info.locations) acc.locations.add(loc);
    if (info.contact && !acc.contact) acc.contact = info.contact;
    if (info.notes && !acc.notes) acc.notes = info.notes;

    for (const mark of info.gridMarks) {
      acc.segments.add(mark.segment);
      if (!acc.availability[mark.segment][mark.day].includes(mark.slotId)) {
        acc.availability[mark.segment][mark.day].push(mark.slotId);
      }
      // Se o professor/coordenação escreveu a sigla do grupo na célula (ex.: "G3", "5ºA", "X - 3A"), captura automaticamente
      if (!isShortClassMarker(mark.rawMark)) {
        const cleanedSigla = mark.rawMark
          .replace(/^x\s*[-–—:/]\s*/i, '')
          .trim()
          .replace(/\s+/g, ' ');
        if (cleanedSigla && !isShortClassMarker(cleanedSigla)) {
          acc.slotGroups[makeSlotGroupKey(mark.segment, mark.day, mark.slotId)] =
            cleanedSigla;
        }
      }
    }
  }

  mergeMetadataFromSummarySheet(wb, accMap);

  const teachers = Array.from(accMap.values())
    .map((acc) => {
      const segments = Array.from(acc.segments);
      const av = normalizeAvailability(acc.availability);
      return {
        name: acc.name,
        subjects: Array.from(acc.subjects).join(', ') || 'A definir',
        locations: Array.from(acc.locations),
        contact: acc.contact,
        notes: acc.notes,
        segments,
        availability: av,
        slotGroups: normalizeSlotGroups(acc.slotGroups),
        totalSlots: countTotalSlots(av, segments),
      };
    })
    .filter((t) => t.totalSlots > 0);

  return {
    teachers,
    warnings,
    formatDetected: teachers.length > 0 ? 'teacher_grid' : 'empty',
  };
}

export function parseExcelWorkbook(
  wb: XLSX.WorkBook,
  fileName = ''
): ParsedExcelResult {
  const warnings: string[] = [];
  const accMap = new Map<string, TeacherAccumulator>();

  // 1. Tenta detectar formato Tabular (ex.: aba "Base Detalhada" ou planilha com colunas Professor + Dia + Horário)
  let tabularSheetName: string | undefined = wb.SheetNames.find((name) => {
    if (isHelperOrExampleSheet(name)) return false;
    const low = norm(name);
    return low.includes('detalhada') || low.includes('base') || low.includes('disponibilidade');
  });

  const checkIsTabular = (sheetName: string): boolean => {
    if (isHelperOrExampleSheet(sheetName)) return false;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[sheetName],
      { defval: '' }
    );
    if (rows.length === 0) return false;
    const headers = Object.keys(rows[0]);
    const hasProf = Boolean(findHeaderKey(headers, ['professor', 'nome', 'docente']));
    const hasDay = Boolean(findHeaderKey(headers, ['dia', 'semana']));
    const hasTime = Boolean(findHeaderKey(headers, ['horario', 'faixa', 'hora', 'tempo']));
    return hasProf && hasDay && hasTime;
  };

  if (tabularSheetName && !checkIsTabular(tabularSheetName)) {
    tabularSheetName = undefined;
  }
  if (!tabularSheetName) {
    tabularSheetName = wb.SheetNames.find(checkIsTabular);
  }

  if (tabularSheetName) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[tabularSheetName],
      { defval: '' }
    );
    const headers = Object.keys(rows[0] ?? {});
    const colProf = findHeaderKey(headers, ['professor', 'nome', 'docente'])!;
    const colSubj = findHeaderKey(headers, ['disciplina', 'materia', 'area']);
    const colLoc = findHeaderKey(headers, ['local', 'sala', 'espaco', 'tag']);
    const colGroup = findHeaderKey(headers, ['grupo', 'sigla', 'turma', 'classe']);
    const colContact = findHeaderKey(headers, ['contato', 'telefone', 'whatsapp', 'email']);
    const colSeg = findHeaderKey(headers, ['segmento', 'nivel', 'etapa', 'ensino']);
    const colDay = findHeaderKey(headers, ['dia', 'semana'])!;
    const colTime = findHeaderKey(headers, ['horario', 'faixa', 'hora', 'tempo'])!;
    const colNotes = findHeaderKey(headers, [
      'observacoesprofessor',
      'observacoesdoprofessor',
      'observacoes',
      'observacao',
      'obs',
      'nota',
    ]);

    rows.forEach((row, idx) => {
      const lineNum = idx + 2;
      const profRaw = String(row[colProf] ?? '').trim();
      if (!profRaw) return;

      const segParsed = colSeg ? parseSegment(row[colSeg]) : null;
      const dayParsed = parseDay(row[colDay]);
      const slotMatch = findSlotMatch(row[colTime], segParsed);

      if (!dayParsed) {
        warnings.push(
          `Linha ${lineNum} (${profRaw}): dia "${String(row[colDay])}" não reconhecido.`
        );
        return;
      }
      if (!slotMatch) {
        warnings.push(
          `Linha ${lineNum} (${profRaw}): horário "${String(row[colTime])}" não pertence ao padrão${segParsed ? ` de ${SEGMENTS[segParsed].shortName}` : ''}.`
        );
        return;
      }

      const slotObj = SEGMENTS[slotMatch.segment].slots.find(
        (s) => s.id === slotMatch.slotId
      )!;
      if (!isSlotAllowedOnDay(slotObj, dayParsed)) {
        warnings.push(
          `Linha ${lineNum} (${profRaw}): horário ${slotObj.label} só é permitido na quarta-feira (Dia de Dobra).`
        );
        return;
      }

      const acc = getOrCreateAcc(accMap, profRaw);
      if (colSubj) {
        const s = String(row[colSubj] ?? '').trim();
        if (s) acc.subjects.add(s);
      }
      if (colLoc) {
        for (const loc of parseLocationsCell(row[colLoc])) {
          acc.locations.add(loc);
        }
      }
      if (colGroup) {
        const g = String(row[colGroup] ?? '').trim();
        if (g && g !== '—' && g !== '-') {
          acc.slotGroups[makeSlotGroupKey(slotMatch.segment, dayParsed, slotMatch.slotId)] = g;
        }
      }
      if (colContact && !acc.contact) {
        const c = String(row[colContact] ?? '').trim();
        if (c && c !== '—' && c !== '-') acc.contact = c;
      }
      if (colNotes && !acc.notes) {
        const n = String(row[colNotes] ?? '').trim();
        if (n) acc.notes = n;
      }

      acc.segments.add(slotMatch.segment);
      if (!acc.availability[slotMatch.segment][dayParsed].includes(slotMatch.slotId)) {
        acc.availability[slotMatch.segment][dayParsed].push(slotMatch.slotId);
      }
    });

    mergeMetadataFromSummarySheet(wb, accMap);

    const teachers = Array.from(accMap.values())
      .map((acc) => {
        const segments = Array.from(acc.segments);
        const av = normalizeAvailability(acc.availability);
        return {
          name: acc.name,
          subjects: Array.from(acc.subjects).join(', ') || 'A definir',
          locations: Array.from(acc.locations),
          contact: acc.contact,
          notes: acc.notes,
          segments,
          availability: av,
          slotGroups: normalizeSlotGroups(acc.slotGroups),
          totalSlots: countTotalSlots(av, segments),
        };
      })
      .filter((t) => t.totalSlots > 0);

    return {
      teachers,
      warnings,
      formatDetected: teachers.length > 0 ? 'tabular' : 'empty',
    };
  }

  // 2. Tenta detectar formato Grade Individual do Professor (1 planilha/aba por professor marcando X nos horários em que DÁ AULA)
  const teacherGridResult = tryParseTeacherGridWorkbook(wb, fileName);
  if (teacherGridResult) {
    return teacherGridResult;
  }

  // 3. Formato Matriz Consolidada (Horário × Segunda..Sexta com nomes dos professores nas células)
  let foundAnyMatrix = false;

  for (const sheetName of wb.SheetNames) {
    if (isHelperOrExampleSheet(sheetName)) continue;

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[sheetName],
      { defval: '' }
    );
    if (rows.length === 0) continue;

    const headers = Object.keys(rows[0]);
    const colTime = findHeaderKey(headers, ['horario', 'faixa', 'hora', 'tempo']);
    const dayColumns: Array<{ header: string; day: DayKey }> = [];
    for (const h of headers) {
      const parsed = parseDay(h);
      if (parsed) dayColumns.push({ header: h, day: parsed });
    }

    if (!colTime || dayColumns.length === 0) continue;
    foundAnyMatrix = true;

    const sheetSegment = parseSegment(sheetName);

    rows.forEach((row, idx) => {
      const rawTime = row[colTime];
      if (!String(rawTime ?? '').trim()) return;

      const slotMatch = findSlotMatch(rawTime, sheetSegment);
      if (!slotMatch) {
        warnings.push(
          `Aba "${sheetName}" linha ${idx + 2}: horário "${String(rawTime)}" não reconhecido.`
        );
        return;
      }

      const slotObj = SEGMENTS[slotMatch.segment].slots.find(
        (s) => s.id === slotMatch.slotId
      )!;

      for (const { header, day } of dayColumns) {
        const cellVal = String(row[header] ?? '').trim();
        if (
          !cellVal ||
          cellVal === '—' ||
          cellVal === '-' ||
          norm(cellVal).includes('nao aplicavel')
        ) {
          continue;
        }

        if (!isSlotAllowedOnDay(slotObj, day)) {
          warnings.push(
            `Aba "${sheetName}" (${slotObj.label} em ${day}): ignorado pois Dia de Dobra é só quarta-feira.`
          );
          continue;
        }

        const entries = cellVal
          .split(/\r?\n/)
          .map((e) => e.trim())
          .filter(Boolean);

        for (const entry of entries) {
          const { name, subjects, locations, groupSigla } = splitNameAndSubject(entry);
          if (!name) continue;
          const acc = getOrCreateAcc(accMap, name);
          if (subjects) acc.subjects.add(subjects);
          for (const loc of locations) acc.locations.add(loc);
          acc.segments.add(slotMatch.segment);
          if (!acc.availability[slotMatch.segment][day].includes(slotMatch.slotId)) {
            acc.availability[slotMatch.segment][day].push(slotMatch.slotId);
          }
          if (groupSigla) {
            acc.slotGroups[makeSlotGroupKey(slotMatch.segment, day, slotMatch.slotId)] =
              groupSigla;
          }
        }
      }
    });
  }

  mergeMetadataFromSummarySheet(wb, accMap);

  const teachers = Array.from(accMap.values())
    .map((acc) => {
      const segments = Array.from(acc.segments);
      const av = normalizeAvailability(acc.availability);
      return {
        name: acc.name,
        subjects: Array.from(acc.subjects).join(', ') || 'A definir',
        locations: Array.from(acc.locations),
        contact: acc.contact,
        notes: acc.notes,
        segments,
        availability: av,
        slotGroups: normalizeSlotGroups(acc.slotGroups),
        totalSlots: countTotalSlots(av, segments),
      };
    })
    .filter((t) => t.totalSlots > 0);

  return {
    teachers,
    warnings,
    formatDetected: foundAnyMatrix && teachers.length > 0 ? 'matrix' : 'empty',
  };
}

export async function parseExcelFile(file: File): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  return parseExcelWorkbook(wb, file.name);
}

function buildTeacherGridSheet(options?: {
  teacherName?: string;
  subjects?: string;
  locations?: string;
  contact?: string;
  notes?: string;
  marks?: Partial<Record<SegmentKey, Partial<Record<DayKey, string[]>>>>;
}): XLSX.WorkSheet {
  const aoa: string[][] = [
    [
      'GRADE DE AULAS DO PROFESSOR — MARQUE COM "X" OS HORÁRIOS EM QUE DÁ AULA',
      '',
      '',
      '',
      '',
      '',
    ],
    ['Professor:', options?.teacherName ?? '', '', '', '', ''],
    ['Disciplina:', options?.subjects ?? '', '', '', '', ''],
    [
      'Local de Aula:',
      options?.locations ?? '',
      '(Opcional — separe vários locais com ";". Veja a aba "Locais e Instruções")',
      '',
      '',
      '',
    ],
    ['Contato:', options?.contact ?? '', '', '', '', ''],
    ['Observações:', options?.notes ?? '', '', '', '', ''],
    [
      'Como preencher:',
      'Marque com X (ou o nome da turma) APENAS os horários em que o professor DÁ AULA. Deixe em branco os horários sem aula.',
      '',
      '',
      '',
      '',
    ],
    ['', '', '', '', '', ''],
  ];

  for (const seg of SEGMENT_LIST) {
    aoa.push([
      seg.name.toUpperCase(),
      'Marque com X os horários em que dá aula',
      '',
      '',
      '',
      '',
    ]);
    aoa.push(['Horário', ...DAYS.map((d) => d.label)]);

    let lastPeriod: string | undefined;
    for (const slot of seg.slots) {
      if (slot.period && slot.period !== lastPeriod) {
        const periodLabel =
          slot.period === 'manha'
            ? 'Turno da Manhã'
            : seg.key === 'fund2'
              ? 'Turno da Tarde (Dia de Dobra – só quarta)'
              : 'Turno da Tarde';
        aoa.push([periodLabel, '', '', '', '', '']);
        lastPeriod = slot.period;
      }

      const rowLabel = slot.note ? `${slot.label} (${slot.note})` : slot.label;
      const dayCells = DAYS.map((d) => {
        if (!isSlotAllowedOnDay(slot, d.key)) return '—';
        const markedSlots = options?.marks?.[seg.key]?.[d.key] ?? [];
        return markedSlots.includes(slot.id) ? 'X' : '';
      });

      aoa.push([rowLabel, ...dayCells]);
    }

    aoa.push(['', '', '', '', '', '']);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 34 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
  ];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 3, c: 2 }, e: { r: 3, c: 5 } },
    { s: { r: 6, c: 1 }, e: { r: 6, c: 5 } },
  ];

  return ws;
}

export function buildExcelTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  // Aba 1: Planilha em branco pronta para preencher (1 professor por planilha ou 1 aba por professor)
  const wsBlank = buildTeacherGridSheet();
  XLSX.utils.book_append_sheet(wb, wsBlank, 'Grade de Aulas');

  // Aba 2: Exemplo preenchido (automaticamente ignorada na importação)
  const wsExample = buildTeacherGridSheet({
    teacherName: 'Ana Beatriz Silva',
    subjects: 'Música / Arte',
    locations: 'Música; Artes',
    contact: '(11) 99812-3456',
    notes: 'Exemplo ilustrativo — esta aba é ignorada automaticamente na importação.',
    marks: {
      infantil: {
        seg: ['infantil_0815_0845', 'infantil_0915_0945'],
        qua: ['infantil_0815_0845', 'infantil_1020_1100'],
        sex: ['infantil_0845_0915'],
      },
      fund1: {
        ter: ['fund1_1340_1410', 'fund1_1415_1455'],
        qui: ['fund1_1340_1410'],
      },
      fund2: {
        qua: ['fund2_1350_1440'],
      },
    },
  });
  XLSX.utils.book_append_sheet(wb, wsExample, 'Exemplo Preenchido');

  // Aba 3: Instruções e Locais de Aula padrão (automaticamente ignorada na importação)
  const infoAoa: string[][] = [
    ['INSTRUÇÕES DE PREENCHIMENTO E IMPORTAÇÃO', ''],
    ['1. Preencha os dados no topo', 'Informe Nome do Professor, Disciplina e Local de Aula (opcional) na aba "Grade de Aulas".'],
    ['2. Marque com X onde o professor DÁ AULA', 'Coloque X (ou o nome da turma, ex.: 3º A) apenas nos horários em que o professor dá aula. Deixe em branco os horários sem aula.'],
    ['3. Dia de Dobra (Fundamental II)', 'Os horários 13:50–14:40 e 14:40–15:30 valem somente na Quarta-feira.'],
    ['4. Vários professores de uma vez', 'Você pode salvar 1 arquivo por professor e selecionar todos juntos ao importar, OU duplicar a aba "Grade de Aulas" no mesmo arquivo (1 aba por professor).'],
    ['5. Abas de apoio', 'As abas "Exemplo Preenchido" e "Locais e Instruções" são ignoradas automaticamente na importação.'],
    ['', ''],
    ['LOCAIS DE AULA PRÉ-CADASTRADOS (use exatamente assim ou crie novos)', 'Dica: separe múltiplos locais com ";"'],
    ...DEFAULT_LOCATION_TAGS.map((tag) => [tag, '']),
  ];
  const wsInfo = XLSX.utils.aoa_to_sheet(infoAoa);
  wsInfo['!cols'] = [{ wch: 42 }, { wch: 78 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Locais e Instruções');

  return wb;
}

export function downloadExcelTemplate(): void {
  const wb = buildExcelTemplateWorkbook();
  XLSX.writeFile(wb, 'modelo-grade-aulas-professor.xlsx');
}

export function mergeImportedIntoExisting(
  imported: ParsedExcelResult['teachers'],
  existingTeachers: TeacherRecord[],
  mode: 'merge' | 'replace_imported'
): Array<
  Omit<TeacherRecord, 'id' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    createdAt?: string;
  }
> {
  const existingByNormName = new Map(
    existingTeachers.map((t) => [norm(t.name), t])
  );

  return imported.map((item) => {
    const match = existingByNormName.get(norm(item.name));
    if (!match) {
      return {
        name: item.name,
        subjects: item.subjects,
        locations: item.locations,
        contact: item.contact,
        notes: item.notes,
        segments: item.segments,
        availability: item.availability,
        slotGroups: normalizeSlotGroups(item.slotGroups),
      };
    }

    if (mode === 'replace_imported') {
      return {
        id: match.id,
        createdAt: match.createdAt,
        name: match.name,
        subjects: item.subjects !== 'A definir' ? item.subjects : match.subjects,
        locations: item.locations.length > 0 ? item.locations : match.locations ?? [],
        groups: match.groups ?? [],
        contact: item.contact || match.contact,
        notes: item.notes || match.notes,
        segments: item.segments,
        availability: item.availability,
        slotGroups: normalizeSlotGroups(item.slotGroups),
      };
    }

    // mode === 'merge': mantém horários já existentes do professor e soma os da planilha
    const mergedAv = createEmptyAvailability();
    const mergedSegments = Array.from(
      new Set([...match.segments, ...item.segments])
    );

    for (const seg of SEGMENT_LIST) {
      for (const day of DAYS) {
        mergedAv[seg.key][day.key] = Array.from(
          new Set([
            ...(match.availability[seg.key]?.[day.key] ?? []),
            ...(item.availability[seg.key]?.[day.key] ?? []),
          ])
        );
      }
    }

    const mergedLocations = Array.from(
      new Set([...(match.locations ?? []), ...item.locations])
    );
    const mergedSlotGroups: SlotGroupMap = {
      ...normalizeSlotGroups(match.slotGroups),
      ...normalizeSlotGroups(item.slotGroups),
    };

    return {
      id: match.id,
      createdAt: match.createdAt,
      name: match.name,
      subjects:
        item.subjects !== 'A definir' && !match.subjects
          ? item.subjects
          : match.subjects || item.subjects,
      locations: mergedLocations,
      groups: match.groups ?? [],
      contact: match.contact || item.contact,
      notes: match.notes || item.notes,
      segments: mergedSegments,
      availability: normalizeAvailability(mergedAv),
      slotGroups: mergedSlotGroups,
    };
  });
}

export interface ExcelFileSummary {
  fileName: string;
  formatDetected: ExcelFormatType;
  teachersFound: number;
  slotsFound: number;
  warningsCount: number;
}

export interface MultiExcelParseResult {
  teachers: ParsedExcelResult['teachers'];
  warnings: string[];
  files: ExcelFileSummary[];
}

export function mergeParsedExcelBatches(
  batches: Array<{ fileName: string; parsed: ParsedExcelResult }>
): MultiExcelParseResult {
  const combinedMap = new Map<
    string,
    {
      name: string;
      subjects: Set<string>;
      locations: Set<string>;
      contact: string;
      notes: string;
      segments: Set<SegmentKey>;
      availability: AvailabilityMap;
      slotGroups: SlotGroupMap;
    }
  >();

  const warnings: string[] = [];
  const files: ExcelFileSummary[] = [];

  for (const { fileName, parsed } of batches) {
    const slotsInFile = parsed.teachers.reduce((sum, t) => sum + t.totalSlots, 0);
    files.push({
      fileName,
      formatDetected: parsed.formatDetected,
      teachersFound: parsed.teachers.length,
      slotsFound: slotsInFile,
      warningsCount: parsed.warnings.length,
    });

    for (const w of parsed.warnings) {
      warnings.push(batches.length > 1 ? `[${fileName}] ${w}` : w);
    }

    for (const t of parsed.teachers) {
      const key = norm(t.name);
      let entry = combinedMap.get(key);
      if (!entry) {
        entry = {
          name: t.name,
          subjects: new Set<string>(),
          locations: new Set<string>(),
          contact: '',
          notes: '',
          segments: new Set<SegmentKey>(),
          availability: createEmptyAvailability(),
          slotGroups: {},
        };
        combinedMap.set(key, entry);
      }

      if (t.subjects && t.subjects !== 'A definir') {
        for (const s of t.subjects.split(',')) {
          const trimmed = s.trim();
          if (trimmed) entry.subjects.add(trimmed);
        }
      }
      for (const loc of t.locations) {
        if (loc.trim()) entry.locations.add(loc.trim());
      }
      if (t.contact && !entry.contact) entry.contact = t.contact;
      if (t.notes) {
        if (!entry.notes) {
          entry.notes = t.notes;
        } else if (!entry.notes.includes(t.notes)) {
          entry.notes = `${entry.notes} | ${t.notes}`;
        }
      }

      for (const seg of t.segments) {
        entry.segments.add(seg);
        for (const day of DAYS) {
          entry.availability[seg][day.key] = Array.from(
            new Set([
              ...entry.availability[seg][day.key],
              ...(t.availability[seg]?.[day.key] ?? []),
            ])
          );
        }
      }

      Object.assign(entry.slotGroups, normalizeSlotGroups(t.slotGroups));
    }
  }

  const teachers = Array.from(combinedMap.values()).map((entry) => {
    const segments = Array.from(entry.segments);
    const av = normalizeAvailability(entry.availability);
    return {
      name: entry.name,
      subjects: Array.from(entry.subjects).join(', ') || 'A definir',
      locations: Array.from(entry.locations),
      contact: entry.contact,
      notes: entry.notes,
      segments,
      availability: av,
      slotGroups: normalizeSlotGroups(entry.slotGroups),
      totalSlots: countTotalSlots(av, segments),
    };
  });

  return { teachers, warnings, files };
}

export function isSpreadsheetFile(file: File): boolean {
  const name = file.name.toLowerCase();
  // Ignora arquivos temporários/ocultos gerados pelo Excel (~$...)
  if (name.startsWith('~$') || name.startsWith('.')) return false;
  return name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv');
}

export function filterSpreadsheetFiles(files: File[]): {
  valid: File[];
  ignoredCount: number;
} {
  const valid: File[] = [];
  let ignoredCount = 0;
  for (const file of files) {
    if (isSpreadsheetFile(file)) {
      valid.push(file);
    } else {
      ignoredCount += 1;
    }
  }
  return { valid, ignoredCount };
}

interface WebkitFileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (
    success: (file: File) => void,
    error?: (err: unknown) => void
  ) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitFileSystemEntryLike[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

async function readEntryRecursively(
  entry: WebkitFileSystemEntryLike,
  prefix = ''
): Promise<File[]> {
  if (entry.isFile && entry.file) {
    return new Promise((resolve) => {
      entry.file!(
        (file) => {
          if (prefix && !(file as File & { webkitRelativePath?: string }).webkitRelativePath) {
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: `${prefix}${file.name}`,
                configurable: true,
              });
            } catch {
              // ignore readonly property environments
            }
          }
          resolve([file]);
        },
        () => resolve([])
      );
    });
  }

  if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    const allEntries: WebkitFileSystemEntryLike[] = [];

    const readBatch = (): Promise<WebkitFileSystemEntryLike[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([])
        );
      });

    while (true) {
      const batch = await readBatch();
      if (batch.length === 0) break;
      allEntries.push(...batch);
    }

    const nestedFiles: File[] = [];
    const nextPrefix = `${prefix}${entry.name}/`;
    for (const child of allEntries) {
      const childFiles = await readEntryRecursively(child, nextPrefix);
      nestedFiles.push(...childFiles);
    }
    return nestedFiles;
  }

  return [];
}

export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries: WebkitFileSystemEntryLike[] = [];

  for (const item of items) {
    const withEntry = item as DataTransferItem & {
      webkitGetAsEntry?: () => WebkitFileSystemEntryLike | null;
    };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }

  if (entries.length > 0) {
    const collected: File[] = [];
    for (const entry of entries) {
      const files = await readEntryRecursively(entry);
      collected.push(...files);
    }
    if (collected.length > 0) return collected;
  }

  return Array.from(dataTransfer.files ?? []);
}

export async function parseMultipleExcelFiles(
  fileList: File[]
): Promise<{
  batches: Array<{ fileName: string; parsed: ParsedExcelResult }>;
  merged: MultiExcelParseResult;
}> {
  const batches: Array<{ fileName: string; parsed: ParsedExcelResult }> = [];
  for (const file of fileList) {
    const displayName =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    try {
      const parsed = await parseExcelFile(file);
      batches.push({ fileName: displayName, parsed });
    } catch {
      batches.push({
        fileName: displayName,
        parsed: {
          teachers: [],
          warnings: [`Não foi possível ler o arquivo "${displayName}". Verifique o formato.`],
          formatDetected: 'empty',
        },
      });
    }
  }
  return {
    batches,
    merged: mergeParsedExcelBatches(batches),
  };
}


