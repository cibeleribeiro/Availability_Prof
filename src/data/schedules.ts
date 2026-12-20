export type DayKey = 'seg' | 'ter' | 'qua' | 'qui' | 'sex';

export type SegmentKey = 'infantil' | 'fund1' | 'fund2';

export interface DayInfo {
  key: DayKey;
  short: string;
  label: string;
}

export interface TimeSlot {
  id: string;
  start: string;
  end: string;
  label: string;
  note?: string;
  period?: 'manha' | 'tarde';
  allowedDays?: DayKey[];
  startMinutes: number;
  endMinutes: number;
}

export interface SegmentConfig {
  key: SegmentKey;
  name: string;
  shortName: string;
  subtitle: string;
  accentBg: string;
  accentBgHover: string;
  accentOnBg: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  badgeClasses: string;
  slots: TimeSlot[];
}

export type AvailabilityMap = Record<SegmentKey, Record<DayKey, string[]>>;

export type SlotGroupMap = Record<string, string>;

export interface TeacherRecord {
  id: string;
  name: string;
  subjects: string;
  contact: string;
  notes: string;
  locations?: string[];
  /** Sigla(s) de grupo atribuída(s) ao professor como padrão */
  groups?: string[];
  segments: SegmentKey[];
  availability: AvailabilityMap;
  originalSegments?: SegmentKey[];
  originalAvailability?: AvailabilityMap;
  /** Sigla do grupo/turma por aula: chave `${segment}|${day}|${slotId}` -> sigla */
  slotGroups?: SlotGroupMap;
  originalSlotGroups?: SlotGroupMap;
  /** Local (sala/espaço) específico por aula: chave `${segment}|${day}|${slotId}` -> local */
  slotLocations?: SlotGroupMap;
  originalSlotLocations?: SlotGroupMap;
  modifiedByAdmin?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_GROUP_SIGLAS: string[] = [
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  '1ºA',
  '2ºA',
  '3ºA',
  '4ºA',
  '5ºA',
  '6ºA',
  '7ºA',
  '8ºA',
  '9ºA',
];

export function makeSlotGroupKey(
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): string {
  return `${segment}|${day}|${slotId}`;
}

export const NO_GROUP_SLOT_VALUE = '__none__';

export function isNoGroupTag(tag?: string | null): boolean {
  const norm = String(tag ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    !norm ||
    norm === '__none__' ||
    norm === '__unassigned__' ||
    norm === 'sem grupo' ||
    norm === 'sem turma' ||
    norm === 'sem turma/grupo' ||
    norm === 'sem turma / sem grupo'
  );
}

export function isSlotExplicitlyWithoutGroup(
  teacher: Pick<TeacherRecord, 'slotGroups'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): boolean {
  const raw = teacher.slotGroups?.[makeSlotGroupKey(segment, day, slotId)];
  return raw !== undefined && isNoGroupTag(raw);
}

export function getExplicitSlotGroup(
  teacher: Pick<TeacherRecord, 'slotGroups'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): string {
  const clean =
    teacher.slotGroups?.[makeSlotGroupKey(segment, day, slotId)]
      ?.trim()
      .replace(/\s+/g, ' ') ?? '';
  if (!clean || isNoGroupTag(clean)) return '';
  return clean;
}

export function getSlotGroup(
  teacher: Pick<TeacherRecord, 'slotGroups' | 'groups'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): string {
  const slotOverride =
    teacher.slotGroups?.[makeSlotGroupKey(segment, day, slotId)]?.trim() ?? '';
  if (slotOverride) {
    return isNoGroupTag(slotOverride) ? '' : slotOverride;
  }
  const teacherGroups = (teacher.groups ?? [])
    .map((g) => g.trim())
    .filter((g) => Boolean(g) && !isNoGroupTag(g));
  return teacherGroups.join(', ');
}

export function isPhysicalEducationTeacher(
  teacher?: Pick<TeacherRecord, 'subjects'> | null
): boolean {
  const norm = String(teacher?.subjects ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    norm.includes('educacao fisica') ||
    norm.includes('ed. fisica') ||
    norm.includes('ed fisica')
  );
}

export interface ParsedGroupTag {
  raw: string;
  agrupada: string;
  grupo: string;
  hasDash: boolean;
}

export function splitGroupTags(raw: string): string[] {
  return String(raw ?? '')
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter((part) => Boolean(part) && !isNoGroupTag(part));
}

export function parseGroupTagParts(rawTag: string): ParsedGroupTag {
  const clean = String(rawTag ?? '').trim().replace(/\s+/g, ' ');
  if (!clean) {
    return { raw: '', agrupada: '', grupo: '', hasDash: false };
  }
  const match = clean.match(/^(.+?)\s*[-–—]\s*(.+)$/);
  if (match) {
    return {
      raw: clean,
      agrupada: match[1].trim(),
      grupo: match[2].trim(),
      hasDash: true,
    };
  }
  return {
    raw: clean,
    agrupada: clean,
    grupo: '',
    hasDash: false,
  };
}

export function replaceAgrupadaInTag(
  rawTag: string,
  oldAgrupada: string,
  newAgrupada: string
): string {
  const clean = String(rawTag ?? '').trim().replace(/\s+/g, ' ');
  const oldClean = oldAgrupada.trim().replace(/\s+/g, ' ').toLowerCase();
  const newClean = newAgrupada.trim().replace(/\s+/g, ' ');
  if (!clean || !oldClean || !newClean) return clean;
  const parsed = parseGroupTagParts(clean);
  if (parsed.agrupada.toLowerCase() !== oldClean) return clean;
  const match = clean.match(/^(.+?)(\s*[-–—]\s*)(.+)$/);
  if (match) {
    return `${newClean}${match[2]}${match[3].trim()}`;
  }
  return newClean;
}

export function replaceGrupoInTag(
  rawTag: string,
  oldGrupo: string,
  newGrupo: string
): string {
  const clean = String(rawTag ?? '').trim().replace(/\s+/g, ' ');
  const oldClean = oldGrupo.trim().replace(/\s+/g, ' ').toLowerCase();
  const newClean = newGrupo.trim().replace(/\s+/g, ' ');
  if (!clean || !oldClean || !newClean) return clean;
  const parsed = parseGroupTagParts(clean);
  if (!parsed.hasDash || parsed.grupo.toLowerCase() !== oldClean) return clean;
  const match = clean.match(/^(.+?)(\s*[-–—]\s*)(.+)$/);
  if (match) {
    return `${match[1].trim()}${match[2]}${newClean}`;
  }
  return clean;
}

export function extractAgrupadasAndGrupos(
  teachers: TeacherRecord[],
  extraSiglas: string[] = []
): { agrupadas: string[]; grupos: string[] } {
  const agMap = new Map<string, string>();
  const grMap = new Map<string, string>();

  const registerRaw = (raw: string) => {
    for (const tag of splitGroupTags(raw)) {
      const parsed = parseGroupTagParts(tag);
      if (parsed.agrupada) {
        const key = parsed.agrupada.toLowerCase();
        if (!agMap.has(key)) agMap.set(key, parsed.agrupada);
      }
      if (parsed.grupo) {
        const key = parsed.grupo.toLowerCase();
        if (!grMap.has(key)) grMap.set(key, parsed.grupo);
      }
    }
  };

  extraSiglas.forEach(registerRaw);
  for (const t of teachers) {
    (t.groups ?? []).forEach(registerRaw);
    Object.values(t.slotGroups ?? {}).forEach(registerRaw);
  }

  const sortPt = (a: string, b: string) =>
    a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

  return {
    agrupadas: Array.from(agMap.values()).sort(sortPt),
    grupos: Array.from(grMap.values()).sort(sortPt),
  };
}

export function rawGroupTagMatchesFilter(
  rawGroupString: string,
  selectedAgrupadas: string[],
  selectedGrupos: string[]
): boolean {
  if (selectedAgrupadas.length === 0 && selectedGrupos.length === 0) {
    return true;
  }
  const tags = splitGroupTags(rawGroupString);
  if (tags.length === 0) return false;

  const agSet = new Set(selectedAgrupadas.map((a) => a.trim().toLowerCase()));
  const grSet = new Set(selectedGrupos.map((g) => g.trim().toLowerCase()));

  return tags.some((tag) => {
    const parsed = parseGroupTagParts(tag);
    const agOk =
      agSet.size === 0 ||
      (parsed.agrupada !== '' && agSet.has(parsed.agrupada.toLowerCase()));
    const grOk =
      grSet.size === 0 ||
      (parsed.grupo !== '' && grSet.has(parsed.grupo.toLowerCase()));
    return agOk && grOk;
  });
}

export function slotMatchesAgrupadaGrupoFilter(
  teacher: Pick<TeacherRecord, 'slotGroups' | 'groups'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string,
  selectedAgrupadas: string[],
  selectedGrupos: string[]
): boolean {
  if (selectedAgrupadas.length === 0 && selectedGrupos.length === 0) {
    return true;
  }
  const slotRaw = getSlotGroup(teacher, segment, day, slotId);
  return rawGroupTagMatchesFilter(slotRaw, selectedAgrupadas, selectedGrupos);
}

export function teacherMatchesAgrupadaGrupoFilter(
  teacher: Pick<TeacherRecord, 'availability' | 'segments' | 'slotGroups' | 'groups'>,
  selectedAgrupadas: string[],
  selectedGrupos: string[]
): boolean {
  if (selectedAgrupadas.length === 0 && selectedGrupos.length === 0) {
    return true;
  }
  let hasAnyActiveSlot = false;
  for (const seg of SEGMENT_LIST) {
    for (const day of DAYS) {
      const slotIds = teacher.availability[seg.key]?.[day.key] ?? [];
      if (slotIds.length > 0) hasAnyActiveSlot = true;
      for (const slotId of slotIds) {
        if (
          slotMatchesAgrupadaGrupoFilter(
            teacher,
            seg.key,
            day.key,
            slotId,
            selectedAgrupadas,
            selectedGrupos
          )
        ) {
          return true;
        }
      }
    }
  }
  if (!hasAnyActiveSlot) {
    return rawGroupTagMatchesFilter(
      (teacher.groups ?? []).join(', '),
      selectedAgrupadas,
      selectedGrupos
    );
  }
  return false;
}

export const NO_ROOM_SLOT_VALUE = '__none__';
export const NO_ROOM_LABEL = 'Sem sala';

export function isNoRoomLocation(tag?: string | null): boolean {
  const norm = String(tag ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    !norm ||
    /^sem (?:sala|local)(?:\s*[-–—]?\s*\d+)?$/.test(norm) ||
    norm === 'sem sala definida' ||
    norm === 'sem sala de aula' ||
    norm === 'sem sala de aula definida' ||
    norm === 'sem local definido' ||
    norm === 'sem local de aula' ||
    norm === 'sem local de aula definido' ||
    norm === '__none__' ||
    norm === '__unassigned__'
  );
}

export function isSlotExplicitlyWithoutRoom(
  teacher: Pick<TeacherRecord, 'slotLocations'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): boolean {
  const raw = teacher.slotLocations?.[makeSlotGroupKey(segment, day, slotId)];
  return raw !== undefined && isNoRoomLocation(raw);
}

export function getExplicitSlotLocation(
  teacher: Pick<TeacherRecord, 'slotLocations'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): string {
  const clean =
    teacher.slotLocations?.[makeSlotGroupKey(segment, day, slotId)]
      ?.trim()
      .replace(/\s+/g, ' ') ?? '';
  if (!clean || isNoRoomLocation(clean)) return '';
  return clean;
}

export function getEffectiveSlotLocations(
  teacher: Pick<TeacherRecord, 'locations' | 'slotLocations'>,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): string[] {
  const rawSlot =
    teacher.slotLocations?.[makeSlotGroupKey(segment, day, slotId)];
  if (rawSlot !== undefined && isNoRoomLocation(rawSlot)) {
    return [];
  }
  const explicit = getExplicitSlotLocation(teacher, segment, day, slotId);
  if (explicit) return [explicit];
  return (teacher.locations ?? [])
    .map((l) => l.trim().replace(/\s+/g, ' '))
    .filter((l) => Boolean(l) && !isNoRoomLocation(l));
}

export function getAllTeacherLocations(
  teacher: Pick<TeacherRecord, 'locations' | 'slotLocations'>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const push = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean || isNoRoomLocation(clean)) return;
    const low = clean.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      result.push(clean);
    }
  };
  (teacher.locations ?? []).forEach(push);
  Object.values(teacher.slotLocations ?? {}).forEach(push);
  return result;
}

export function teacherSlotMatchesLocation(
  teacher: Pick<TeacherRecord, 'locations' | 'slotLocations'>,
  locationKeyOrTag: string,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): boolean {
  const eff = getEffectiveSlotLocations(teacher, segment, day, slotId);
  if (
    locationKeyOrTag === '__none__' ||
    locationKeyOrTag === '__unassigned__' ||
    isNoRoomLocation(locationKeyOrTag)
  ) {
    return eff.length === 0;
  }
  const low = locationKeyOrTag.trim().toLowerCase();
  return eff.some((l) => l.toLowerCase() === low);
}

export function normalizeSlotGroups(raw?: SlotGroupMap): SlotGroupMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: SlotGroupMap = {};
  for (const [k, v] of Object.entries(raw)) {
    const clean = String(v ?? '').trim().replace(/\s+/g, ' ');
    if (k && clean) {
      result[k] = clean;
    }
  }
  return result;
}

export type CellLabelMode = 'teacher' | 'subject';

export function formatShortTeacherName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0]}.`;
}

export function getCellDisplayLabel(
  teacher: Pick<TeacherRecord, 'name' | 'subjects'>,
  mode: CellLabelMode
): string {
  if (mode === 'subject') {
    const raw = (teacher.subjects ?? '').trim().replace(/\s+/g, ' ');
    const low = raw.toLowerCase();
    if (
      raw &&
      low !== 'não informada' &&
      low !== 'nao informada' &&
      low !== 'sem disciplina'
    ) {
      return raw;
    }
  }
  return formatShortTeacherName(teacher.name);
}

export interface SlotPeriodGroup {
  key: 'manha' | 'tarde' | 'unico';
  label?: string;
  slots: TimeSlot[];
}

export function groupSlotsByPeriod(slots: TimeSlot[]): SlotPeriodGroup[] {
  const hasPeriods = slots.some((s) => Boolean(s.period));
  if (!hasPeriods) {
    return slots.length > 0 ? [{ key: 'unico', slots }] : [];
  }
  const groups: SlotPeriodGroup[] = [];
  for (const slot of slots) {
    const p = slot.period ?? 'unico';
    const last = groups[groups.length - 1];
    if (last && last.key === p) {
      last.slots.push(slot);
    } else {
      groups.push({
        key: p,
        label:
          p === 'manha'
            ? 'Turno da Manhã'
            : p === 'tarde'
              ? 'Turno da Tarde'
              : undefined,
        slots: [slot],
      });
    }
  }
  return groups;
}

export interface OverlapConflict {
  day: DayKey;
  segmentA: SegmentKey;
  slotA: TimeSlot;
  segmentB: SegmentKey;
  slotB: TimeSlot;
  isSameSegment: boolean;
}

export const DAYS: DayInfo[] = [
  { key: 'seg', short: 'Seg', label: 'Segunda-feira' },
  { key: 'ter', short: 'Ter', label: 'Terça-feira' },
  { key: 'qua', short: 'Qua', label: 'Quarta-feira' },
  { key: 'qui', short: 'Qui', label: 'Quinta-feira' },
  { key: 'sex', short: 'Sex', label: 'Sexta-feira' },
];

export const SUGGESTED_SUBJECTS: string[] = [
  'Polivalente / Regente',
  'Língua Portuguesa',
  'Matemática',
  'Ciências',
  'História',
  'Geografia',
  'Inglês',
  'Educação Física',
  'Arte',
  'Música',
  'Ensino Religioso',
  'Informática / Robótica',
  'Filosofia',
  'Espanhol',
];

export const DEFAULT_LOCATION_TAGS: string[] = [
  'Artes',
  'Artes e refeitório',
  'Biblioteca',
  'Música',
  'Quadra',
  'Quadra, pátio vermelho e alpendre',
  'Idiomas',
  'Idiomas, sala 2',
  'Sala 2',
  'Conhecimento 1',
  'Conhecimento 1, refeitório',
  'Conhecimento 2',
  'Geometria',
  'Matemática',
];

export interface LocationColorTheme {
  badge: string;
  dot: string;
}

export type CellColorMode = 'location' | 'subject';

function normalizeLocationKey(tag: string): string {
  return tag
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface SubjectColorEntry {
  label: string;
  theme: LocationColorTheme;
}

export const SUBJECT_COLOR_LEGEND: SubjectColorEntry[] = [
  {
    label: 'Língua Port.',
    theme: {
      badge: 'bg-green-400 text-slate-950 border-green-600',
      dot: 'bg-green-600',
    },
  },
  {
    label: 'Matemática',
    theme: {
      badge: 'bg-sky-400 text-slate-950 border-sky-600',
      dot: 'bg-sky-500',
    },
  },
  {
    label: 'Geometria',
    theme: {
      badge: 'bg-fuchsia-400 text-slate-950 border-fuchsia-600',
      dot: 'bg-fuchsia-500',
    },
  },
  {
    label: 'História',
    theme: {
      badge: 'bg-yellow-300 text-slate-950 border-yellow-500',
      dot: 'bg-yellow-500',
    },
  },
  {
    label: 'Geografia',
    theme: {
      badge: 'bg-slate-200 text-slate-900 border-slate-400',
      dot: 'bg-slate-400',
    },
  },
  {
    label: 'Ciências',
    theme: {
      badge: 'bg-amber-800 text-white border-amber-950',
      dot: 'bg-amber-800',
    },
  },
  {
    label: 'Química',
    theme: {
      badge: 'bg-lime-800 text-white border-lime-950',
      dot: 'bg-lime-800',
    },
  },
  {
    label: 'Física',
    theme: {
      badge: 'bg-zinc-100 text-slate-900 border-zinc-300',
      dot: 'bg-zinc-400',
    },
  },
  {
    label: 'Filosofia',
    theme: {
      badge: 'bg-zinc-600 text-white border-zinc-800',
      dot: 'bg-zinc-600',
    },
  },
  {
    label: 'Arte',
    theme: {
      badge: 'bg-amber-400 text-slate-950 border-amber-600',
      dot: 'bg-amber-500',
    },
  },
  {
    label: 'Música',
    theme: {
      badge: 'bg-pink-400 text-slate-950 border-pink-600',
      dot: 'bg-pink-500',
    },
  },
  {
    label: 'Ed. Física',
    theme: {
      badge: 'bg-lime-300 text-slate-950 border-lime-500',
      dot: 'bg-lime-500',
    },
  },
  {
    label: 'Inglês',
    theme: {
      badge: 'bg-red-500 text-white border-red-700',
      dot: 'bg-red-600',
    },
  },
  {
    label: 'Espanhol',
    theme: {
      badge: 'bg-rose-400 text-slate-950 border-rose-600',
      dot: 'bg-rose-500',
    },
  },
  {
    label: 'Form. do Leitor',
    theme: {
      badge: 'bg-violet-600 text-white border-violet-800',
      dot: 'bg-violet-600',
    },
  },
];

const NEUTRAL_SUBJECT_THEME: LocationColorTheme = {
  badge: 'bg-slate-100 text-slate-700 border-slate-300',
  dot: 'bg-slate-400',
};

const FALLBACK_SUBJECT_THEMES: LocationColorTheme[] = [
  { badge: 'bg-cyan-200 text-cyan-950 border-cyan-400', dot: 'bg-cyan-600' },
  { badge: 'bg-teal-200 text-teal-950 border-teal-400', dot: 'bg-teal-600' },
  { badge: 'bg-indigo-200 text-indigo-950 border-indigo-400', dot: 'bg-indigo-600' },
  { badge: 'bg-orange-200 text-orange-950 border-orange-400', dot: 'bg-orange-600' },
  { badge: 'bg-emerald-200 text-emerald-950 border-emerald-400', dot: 'bg-emerald-600' },
];

export function getSubjectColorTheme(subjectRaw?: string): LocationColorTheme {
  const norm = normalizeLocationKey(subjectRaw ?? '');
  if (
    !norm ||
    norm === 'nao informada' ||
    norm === 'sem disciplina'
  ) {
    return NEUTRAL_SUBJECT_THEME;
  }

  // Ordem específica para evitar colisões (ex.: Ed. Física antes de Física)
  if (norm.includes('lingua port') || norm.includes('portugues') || /\bport\.?\b/.test(norm)) {
    return SUBJECT_COLOR_LEGEND[0].theme;
  }
  if (norm.includes('matematica') || /\bmat\.?\b/.test(norm)) {
    return SUBJECT_COLOR_LEGEND[1].theme;
  }
  if (norm.includes('geometria') || /\bgeom\.?\b/.test(norm)) {
    return SUBJECT_COLOR_LEGEND[2].theme;
  }
  if (norm.includes('historia') || /\bhist\.?\b/.test(norm)) {
    return SUBJECT_COLOR_LEGEND[3].theme;
  }
  if (norm.includes('geografia') || /\bgeo\.?\b/.test(norm)) {
    return SUBJECT_COLOR_LEGEND[4].theme;
  }
  if (norm.includes('ciencias') || norm.includes('ciencia') || norm.includes('biologia')) {
    return SUBJECT_COLOR_LEGEND[5].theme;
  }
  if (norm.includes('quimica')) {
    return SUBJECT_COLOR_LEGEND[6].theme;
  }
  if (norm.includes('ed. fisica') || norm.includes('ed fisica') || norm.includes('educacao fisica')) {
    return SUBJECT_COLOR_LEGEND[11].theme;
  }
  if (norm.includes('fisica')) {
    return SUBJECT_COLOR_LEGEND[7].theme;
  }
  if (norm.includes('filosofia')) {
    return SUBJECT_COLOR_LEGEND[8].theme;
  }
  if (norm.includes('arte')) {
    return SUBJECT_COLOR_LEGEND[9].theme;
  }
  if (norm.includes('musica') || norm.includes('musical')) {
    return SUBJECT_COLOR_LEGEND[10].theme;
  }
  if (norm.includes('ingles')) {
    return SUBJECT_COLOR_LEGEND[12].theme;
  }
  if (norm.includes('espanhol')) {
    return SUBJECT_COLOR_LEGEND[13].theme;
  }
  if (norm.includes('leitor') || norm.includes('leitura') || norm.includes('form. do leitor')) {
    return SUBJECT_COLOR_LEGEND[14].theme;
  }

  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_SUBJECT_THEMES[hash % FALLBACK_SUBJECT_THEMES.length];
}

// Mapa explícito: cada um dos 14 locais padrão possui uma cor única e distinta
const EXPLICIT_LOCATION_THEMES: Record<string, LocationColorTheme> = {
  artes: {
    badge: 'bg-rose-100 text-rose-800 border-rose-300',
    dot: 'bg-rose-500',
  },
  'artes e refeitorio': {
    badge: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300',
    dot: 'bg-fuchsia-500',
  },
  biblioteca: {
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
  },
  musica: {
    badge: 'bg-violet-100 text-violet-800 border-violet-300',
    dot: 'bg-violet-500',
  },
  quadra: {
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dot: 'bg-emerald-500',
  },
  'quadra, patio vermelho e alpendre': {
    badge: 'bg-red-100 text-red-800 border-red-300',
    dot: 'bg-red-500',
  },
  idiomas: {
    badge: 'bg-sky-100 text-sky-800 border-sky-300',
    dot: 'bg-sky-500',
  },
  'idiomas, sala 2': {
    badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
    dot: 'bg-cyan-500',
  },
  'sala 2': {
    badge: 'bg-blue-100 text-blue-800 border-blue-300',
    dot: 'bg-blue-500',
  },
  'conhecimento 1': {
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    dot: 'bg-indigo-500',
  },
  'conhecimento 1, refeitorio': {
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    dot: 'bg-purple-500',
  },
  'conhecimento 2': {
    badge: 'bg-teal-100 text-teal-800 border-teal-300',
    dot: 'bg-teal-500',
  },
  geometria: {
    badge: 'bg-orange-100 text-orange-900 border-orange-300',
    dot: 'bg-orange-500',
  },
  matematica: {
    badge: 'bg-lime-100 text-lime-900 border-lime-300',
    dot: 'bg-lime-500',
  },
};

// Cores exclusivas para novas tags personalizadas criadas pela coordenação (não repetem as 14 acima)
const EXTRA_CUSTOM_LOCATION_THEMES: LocationColorTheme[] = [
  { badge: 'bg-yellow-100 text-yellow-900 border-yellow-300', dot: 'bg-yellow-500' },
  { badge: 'bg-pink-100 text-pink-800 border-pink-300', dot: 'bg-pink-500' },
  { badge: 'bg-green-100 text-green-800 border-green-300', dot: 'bg-green-500' },
  { badge: 'bg-stone-200 text-stone-800 border-stone-400', dot: 'bg-stone-600' },
  { badge: 'bg-rose-200 text-rose-950 border-rose-400', dot: 'bg-rose-700' },
  { badge: 'bg-sky-200 text-sky-950 border-sky-400', dot: 'bg-sky-700' },
  { badge: 'bg-emerald-200 text-emerald-950 border-emerald-400', dot: 'bg-emerald-700' },
  { badge: 'bg-violet-200 text-violet-950 border-violet-400', dot: 'bg-violet-700' },
  { badge: 'bg-amber-200 text-amber-950 border-amber-400', dot: 'bg-amber-700' },
  { badge: 'bg-teal-200 text-teal-950 border-teal-400', dot: 'bg-teal-700' },
  { badge: 'bg-orange-200 text-orange-950 border-orange-400', dot: 'bg-orange-700' },
  { badge: 'bg-indigo-200 text-indigo-950 border-indigo-400', dot: 'bg-indigo-700' },
];

export function getLocationColorTheme(
  tag: string,
  allKnownTags?: string[]
): LocationColorTheme {
  const key = normalizeLocationKey(tag);
  if (EXPLICIT_LOCATION_THEMES[key]) {
    return EXPLICIT_LOCATION_THEMES[key];
  }

  if (allKnownTags && allKnownTags.length > 0) {
    const customKeys = Array.from(
      new Set(
        allKnownTags
          .map(normalizeLocationKey)
          .filter((k) => k && !EXPLICIT_LOCATION_THEMES[k])
      )
    );
    const idx = customKeys.indexOf(key);
    if (idx !== -1) {
      return EXTRA_CUSTOM_LOCATION_THEMES[idx % EXTRA_CUSTOM_LOCATION_THEMES.length];
    }
  }

  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return EXTRA_CUSTOM_LOCATION_THEMES[hash % EXTRA_CUSTOM_LOCATION_THEMES.length];
}

export function getLocationTagClasses(
  tag: string,
  allKnownTags?: string[]
): string {
  return getLocationColorTheme(tag, allKnownTags).badge;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function makeSlot(
  segment: SegmentKey,
  start: string,
  end: string,
  options?: { note?: string; period?: 'manha' | 'tarde'; allowedDays?: DayKey[] }
): TimeSlot {
  return {
    id: `${segment}_${start.replace(':', '')}_${end.replace(':', '')}`,
    start,
    end,
    label: `${start}–${end}`,
    note: options?.note,
    period: options?.period,
    allowedDays: options?.allowedDays,
    startMinutes: toMinutes(start),
    endMinutes: toMinutes(end),
  };
}

export const SEGMENTS: Record<SegmentKey, SegmentConfig> = {
  infantil: {
    key: 'infantil',
    name: 'Educação Infantil',
    shortName: 'Infantil',
    subtitle: '12 faixas manhã (08:15–11:30) + 12 faixas tarde (13:40–16:20)',
    accentBg: 'bg-yellow-400',
    accentBgHover: 'hover:bg-yellow-500',
    accentOnBg: 'text-slate-950',
    accentSoft: 'bg-yellow-50',
    accentBorder: 'border-yellow-300',
    accentText: 'text-amber-900',
    badgeClasses: 'bg-yellow-100 text-amber-900 border-yellow-300',
    slots: [
      makeSlot('infantil', '08:15', '08:45', { period: 'manha' }),
      makeSlot('infantil', '08:45', '09:15', { period: 'manha' }),
      makeSlot('infantil', '08:55', '09:25', { period: 'manha' }),
      makeSlot('infantil', '09:15', '09:45', { period: 'manha' }),
      makeSlot('infantil', '09:20', '09:50', { period: 'manha' }),
      makeSlot('infantil', '09:30', '10:00', { period: 'manha' }),
      makeSlot('infantil', '09:35', '10:15', { period: 'manha' }),
      makeSlot('infantil', '09:50', '10:20', { period: 'manha' }),
      makeSlot('infantil', '10:10', '10:50', { period: 'manha' }),
      makeSlot('infantil', '10:20', '11:00', { period: 'manha' }),
      makeSlot('infantil', '10:30', '11:00', { period: 'manha' }),
      makeSlot('infantil', '10:50', '11:30', { period: 'manha' }),
      makeSlot('infantil', '13:40', '14:10', { period: 'tarde' }),
      makeSlot('infantil', '13:45', '14:15', { period: 'tarde' }),
      makeSlot('infantil', '13:45', '14:25', { period: 'tarde' }),
      makeSlot('infantil', '14:10', '14:40', { period: 'tarde' }),
      makeSlot('infantil', '14:15', '14:45', { period: 'tarde' }),
      makeSlot('infantil', '14:25', '15:05', { period: 'tarde' }),
      makeSlot('infantil', '14:30', '15:10', { period: 'tarde' }),
      makeSlot('infantil', '14:50', '15:20', { period: 'tarde' }),
      makeSlot('infantil', '14:55', '15:25', { period: 'tarde' }),
      makeSlot('infantil', '15:15', '15:45', { period: 'tarde' }),
      makeSlot('infantil', '15:25', '15:55', { period: 'tarde' }),
      makeSlot('infantil', '15:50', '16:20', { period: 'tarde' }),
    ],
  },
  fund1: {
    key: 'fund1',
    name: 'Fundamental I',
    shortName: 'Fund. I',
    subtitle: '5 tempos manhã (08:10–11:50) + 6 tempos tarde (13:40–17:55)',
    accentBg: 'bg-pink-600',
    accentBgHover: 'hover:bg-pink-700',
    accentOnBg: 'text-white',
    accentSoft: 'bg-pink-50',
    accentBorder: 'border-pink-200',
    accentText: 'text-pink-700',
    badgeClasses: 'bg-pink-100 text-pink-800 border-pink-200',
    slots: [
      makeSlot('fund1', '08:10', '08:50', { period: 'manha' }),
      makeSlot('fund1', '08:55', '09:35', { period: 'manha' }),
      makeSlot('fund1', '09:40', '10:20', { period: 'manha' }),
      makeSlot('fund1', '10:25', '11:05', { period: 'manha' }),
      makeSlot('fund1', '11:10', '11:50', { period: 'manha' }),
      makeSlot('fund1', '13:40', '14:10', { period: 'tarde' }),
      makeSlot('fund1', '14:15', '14:55', { period: 'tarde' }),
      makeSlot('fund1', '15:00', '15:40', { period: 'tarde' }),
      makeSlot('fund1', '15:45', '16:25', { period: 'tarde' }),
      makeSlot('fund1', '16:30', '17:10', { period: 'tarde' }),
      makeSlot('fund1', '17:15', '17:55', { period: 'tarde' }),
    ],
  },
  fund2: {
    key: 'fund2',
    name: 'Fundamental II',
    shortName: 'Fund. II',
    subtitle: '5 tempos manhã + 2 tempos Dia de Dobra (só quarta)',
    accentBg: 'bg-purple-600',
    accentBgHover: 'hover:bg-purple-700',
    accentOnBg: 'text-white',
    accentSoft: 'bg-purple-50',
    accentBorder: 'border-purple-200',
    accentText: 'text-purple-700',
    badgeClasses: 'bg-purple-100 text-purple-800 border-purple-200',
    slots: [
      makeSlot('fund2', '08:00', '08:50', { period: 'manha' }),
      makeSlot('fund2', '08:50', '09:40', { period: 'manha' }),
      makeSlot('fund2', '10:20', '11:10', { period: 'manha' }),
      makeSlot('fund2', '11:10', '12:00', { period: 'manha' }),
      makeSlot('fund2', '12:00', '12:50', { period: 'manha' }),
      makeSlot('fund2', '13:50', '14:40', {
        period: 'tarde',
        note: 'Dia de Dobra – só quarta',
        allowedDays: ['qua'],
      }),
      makeSlot('fund2', '14:40', '15:30', {
        period: 'tarde',
        note: 'Dia de Dobra – só quarta',
        allowedDays: ['qua'],
      }),
    ],
  },
};

export const SEGMENT_LIST: SegmentConfig[] = [
  SEGMENTS.infantil,
  SEGMENTS.fund1,
  SEGMENTS.fund2,
];

export function isSlotAllowedOnDay(slot: TimeSlot, day: DayKey): boolean {
  if (!slot.allowedDays) return true;
  return slot.allowedDays.includes(day);
}

export function createEmptyAvailability(): AvailabilityMap {
  return {
    infantil: { seg: [], ter: [], qua: [], qui: [], sex: [] },
    fund1: { seg: [], ter: [], qua: [], qui: [], sex: [] },
    fund2: { seg: [], ter: [], qua: [], qui: [], sex: [] },
  };
}

export function normalizeAvailability(raw?: Partial<AvailabilityMap>): AvailabilityMap {
  const empty = createEmptyAvailability();
  for (const seg of SEGMENT_LIST) {
    for (const day of DAYS) {
      const validIds = new Set(
        seg.slots.filter((s) => isSlotAllowedOnDay(s, day.key)).map((s) => s.id)
      );
      const list = raw?.[seg.key]?.[day.key] ?? [];
      empty[seg.key][day.key] = Array.from(new Set(list.filter((id) => validIds.has(id))));
    }
  }
  return empty;
}

export function slotsOverlap(a: TimeSlot, b: TimeSlot): boolean {
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export interface TeacherMoveConflict {
  segment: SegmentKey;
  slot: TimeSlot;
}

/**
 * Verifica se o professor já possui outra aula vinculada (no mesmo horário exato
 * ou em horário sobreposto em qualquer segmento) no destino desejado,
 * desconsiderando apenas a aula de origem que está sendo movimentada.
 */
export function findTeacherMoveConflict(
  availability: AvailabilityMap,
  fromSegment: SegmentKey,
  fromDay: DayKey,
  fromSlotId: string,
  toSegment: SegmentKey,
  toDay: DayKey,
  toSlotId: string
): TeacherMoveConflict | null {
  if (fromSegment === toSegment && fromDay === toDay && fromSlotId === toSlotId) {
    return null;
  }
  const targetSlot = SEGMENTS[toSegment].slots.find((s) => s.id === toSlotId);
  if (!targetSlot) return null;

  for (const seg of SEGMENT_LIST) {
    const dayIds = availability[seg.key]?.[toDay] ?? [];
    for (const existingId of dayIds) {
      if (seg.key === fromSegment && toDay === fromDay && existingId === fromSlotId) {
        continue;
      }
      if (seg.key === toSegment && existingId === toSlotId) {
        return { segment: seg.key, slot: targetSlot };
      }
      const existingSlot = seg.slots.find((s) => s.id === existingId);
      if (existingSlot && slotsOverlap(existingSlot, targetSlot)) {
        return { segment: seg.key, slot: existingSlot };
      }
    }
  }
  return null;
}

export interface AgrupadaGrupoTimeConflict {
  otherTeacher: TeacherRecord;
  otherSegment: SegmentKey;
  otherSlot: TimeSlot;
  agrupada: string;
  grupo: string;
  displayTag: string;
}

export function extractNormalizedAgrupadaGrupoPairs(
  rawGroupString: string
): Array<{ key: string; agrupada: string; grupo: string; displayTag: string }> {
  const result: Array<{
    key: string;
    agrupada: string;
    grupo: string;
    displayTag: string;
  }> = [];
  const seen = new Set<string>();
  for (const tag of splitGroupTags(rawGroupString)) {
    const parsed = parseGroupTagParts(tag);
    if (!parsed.agrupada || !parsed.grupo) continue;
    const key = `${parsed.agrupada.toLowerCase()}||${parsed.grupo.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push({
        key,
        agrupada: parsed.agrupada,
        grupo: parsed.grupo,
        displayTag: parsed.raw,
      });
    }
  }
  return result;
}

export function findAgrupadaGrupoTimeConflict(
  allTeachers: TeacherRecord[],
  teacher: Pick<TeacherRecord, 'id' | 'groups' | 'slotGroups'>,
  targetSegment: SegmentKey,
  targetDay: DayKey,
  targetSlotId: string,
  options?: {
    fromSegment?: SegmentKey;
    fromDay?: DayKey;
    fromSlotId?: string;
    overrideRawGroup?: string;
  }
): AgrupadaGrupoTimeConflict | null {
  const targetSlot = SEGMENTS[targetSegment].slots.find((s) => s.id === targetSlotId);
  if (!targetSlot) return null;

  let candidateRaw = options?.overrideRawGroup;
  if (candidateRaw === undefined) {
    if (options?.fromSegment && options?.fromDay && options?.fromSlotId) {
      candidateRaw = getSlotGroup(
        teacher,
        options.fromSegment,
        options.fromDay,
        options.fromSlotId
      );
    } else {
      candidateRaw = getSlotGroup(teacher, targetSegment, targetDay, targetSlotId);
    }
  }

  const candidatePairs = extractNormalizedAgrupadaGrupoPairs(candidateRaw);
  if (candidatePairs.length === 0) return null;
  const candidateByKey = new Map(candidatePairs.map((p) => [p.key, p]));

  for (const other of allTeachers) {
    if (other.id === teacher.id) continue;
    for (const seg of SEGMENT_LIST) {
      for (const otherSlotId of other.availability[seg.key]?.[targetDay] ?? []) {
        const otherSlot = seg.slots.find((s) => s.id === otherSlotId);
        if (!otherSlot || !slotsOverlap(otherSlot, targetSlot)) continue;
        const otherRaw = getSlotGroup(other, seg.key, targetDay, otherSlotId);
        for (const otherPair of extractNormalizedAgrupadaGrupoPairs(otherRaw)) {
          if (candidateByKey.has(otherPair.key)) {
            const matched = candidateByKey.get(otherPair.key)!;
            return {
              otherTeacher: other,
              otherSegment: seg.key,
              otherSlot,
              agrupada: matched.agrupada,
              grupo: matched.grupo,
              displayTag: matched.displayTag,
            };
          }
        }
      }
    }
  }

  return null;
}

export function detectOverlaps(
  availability: AvailabilityMap,
  activeSegments: SegmentKey[]
): OverlapConflict[] {
  const conflicts: OverlapConflict[] = [];

  for (const day of DAYS) {
    const selectedEntries: Array<{ segment: SegmentKey; slot: TimeSlot }> = [];

    for (const segKey of activeSegments) {
      const slotMap = new Map(SEGMENTS[segKey].slots.map((s) => [s.id, s]));
      const ids = availability[segKey]?.[day.key] ?? [];
      for (const id of ids) {
        const slot = slotMap.get(id);
        if (slot) {
          selectedEntries.push({ segment: segKey, slot });
        }
      }
    }

    for (let i = 0; i < selectedEntries.length; i++) {
      for (let j = i + 1; j < selectedEntries.length; j++) {
        const a = selectedEntries[i];
        const b = selectedEntries[j];
        if (slotsOverlap(a.slot, b.slot)) {
          conflicts.push({
            day: day.key,
            segmentA: a.segment,
            slotA: a.slot,
            segmentB: b.segment,
            slotB: b.slot,
            isSameSegment: a.segment === b.segment,
          });
        }
      }
    }
  }

  return conflicts;
}

export function getCellOverlaps(
  conflicts: OverlapConflict[],
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): OverlapConflict[] {
  return conflicts.filter(
    (c) =>
      c.day === day &&
      ((c.segmentA === segment && c.slotA.id === slotId) ||
        (c.segmentB === segment && c.slotB.id === slotId))
  );
}

export interface RoomConflictEntry {
  location: string;
  day: DayKey;
  teacherA: TeacherRecord;
  segmentA: SegmentKey;
  slotA: TimeSlot;
  teacherB: TeacherRecord;
  segmentB: SegmentKey;
  slotB: TimeSlot;
}

/**
 * Detecta conflitos onde dois professores diferentes ocupam o mesmo local (sala)
 * no mesmo dia em faixas de horário coincidentes (inclusive entre segmentos distintos).
 */
export function detectRoomConflicts(teachers: TeacherRecord[]): RoomConflictEntry[] {
  const conflicts: RoomConflictEntry[] = [];
  const slotMapBySeg: Record<SegmentKey, Map<string, TimeSlot>> = {
    infantil: new Map(SEGMENTS.infantil.slots.map((s) => [s.id, s])),
    fund1: new Map(SEGMENTS.fund1.slots.map((s) => [s.id, s])),
    fund2: new Map(SEGMENTS.fund2.slots.map((s) => [s.id, s])),
  };

  for (let i = 0; i < teachers.length; i++) {
    const tA = teachers[i];
    if (getAllTeacherLocations(tA).length === 0) continue;

    for (let j = i + 1; j < teachers.length; j++) {
      const tB = teachers[j];
      if (tA.id === tB.id) continue;
      if (getAllTeacherLocations(tB).length === 0) continue;

      for (const day of DAYS) {
        const entriesA: Array<{ segment: SegmentKey; slot: TimeSlot }> = [];
        for (const segKey of tA.segments) {
          for (const id of tA.availability[segKey]?.[day.key] ?? []) {
            const slot = slotMapBySeg[segKey].get(id);
            if (slot) entriesA.push({ segment: segKey, slot });
          }
        }
        if (entriesA.length === 0) continue;

        const entriesB: Array<{ segment: SegmentKey; slot: TimeSlot }> = [];
        for (const segKey of tB.segments) {
          for (const id of tB.availability[segKey]?.[day.key] ?? []) {
            const slot = slotMapBySeg[segKey].get(id);
            if (slot) entriesB.push({ segment: segKey, slot });
          }
        }
        if (entriesB.length === 0) continue;

        for (const a of entriesA) {
          const aLocs = getEffectiveSlotLocations(tA, a.segment, day.key, a.slot.id);
          if (aLocs.length === 0) continue;

          for (const b of entriesB) {
            if (!slotsOverlap(a.slot, b.slot)) continue;
            const bLocs = getEffectiveSlotLocations(tB, b.segment, day.key, b.slot.id);
            if (bLocs.length === 0) continue;

            const bLowMap = new Map(bLocs.map((l) => [l.toLowerCase(), l]));
            const seenShared = new Set<string>();
            for (const location of aLocs) {
              const key = location.toLowerCase();
              if (bLowMap.has(key) && !seenShared.has(key)) {
                seenShared.add(key);
                conflicts.push({
                  location,
                  day: day.key,
                  teacherA: tA,
                  segmentA: a.segment,
                  slotA: a.slot,
                  teacherB: tB,
                  segmentB: b.segment,
                  slotB: b.slot,
                });
              }
            }
          }
        }
      }
    }
  }

  return conflicts;
}

export function getCellRoomConflicts(
  roomConflicts: RoomConflictEntry[],
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): RoomConflictEntry[] {
  return roomConflicts.filter(
    (c) =>
      c.day === day &&
      ((c.segmentA === segment && c.slotA.id === slotId) ||
        (c.segmentB === segment && c.slotB.id === slotId))
  );
}

export function getTeacherRoomConflictsForCell(
  roomConflicts: RoomConflictEntry[],
  teacherId: string,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): Array<{
  location: string;
  otherTeacher: TeacherRecord;
  otherSegment: SegmentKey;
  otherSlot: TimeSlot;
}> {
  const results: Array<{
    location: string;
    otherTeacher: TeacherRecord;
    otherSegment: SegmentKey;
    otherSlot: TimeSlot;
  }> = [];

  for (const c of roomConflicts) {
    if (c.day !== day) continue;
    if (
      c.teacherA.id === teacherId &&
      c.segmentA === segment &&
      c.slotA.id === slotId
    ) {
      results.push({
        location: c.location,
        otherTeacher: c.teacherB,
        otherSegment: c.segmentB,
        otherSlot: c.slotB,
      });
    } else if (
      c.teacherB.id === teacherId &&
      c.segmentB === segment &&
      c.slotB.id === slotId
    ) {
      results.push({
        location: c.location,
        otherTeacher: c.teacherA,
        otherSegment: c.segmentA,
        otherSlot: c.slotA,
      });
    }
  }

  return results;
}

export interface SlotLocationOccupant {
  teacher: TeacherRecord;
  segment: SegmentKey;
  slot: TimeSlot;
  isSameExactCell: boolean;
}

export interface SlotLocationOccupancy {
  free: string[];
  occupied: Array<{
    location: string;
    occupants: SlotLocationOccupant[];
    hasOtherSegment: boolean;
  }>;
  occupiedElsewhere: Array<{
    location: string;
    occupants: SlotLocationOccupant[];
  }>;
}

/**
 * Averigua todas as aulas sobrepostas em TODOS os segmentos para o dia/horário
 * informado e retorna quais locais (salas/espaços) estão ocupados e quais estão livres.
 */
export function getSlotLocationOccupancy(
  teachers: TeacherRecord[],
  allLocationTags: string[],
  day: DayKey,
  targetSlot: TimeSlot,
  targetSegment?: SegmentKey
): SlotLocationOccupancy {
  const uniqueTags: string[] = [];
  const tagByLow = new Map<string, string>();
  for (const raw of allLocationTags) {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean || isNoRoomLocation(clean)) continue;
    const low = clean.toLowerCase();
    if (!tagByLow.has(low)) {
      tagByLow.set(low, clean);
      uniqueTags.push(clean);
    }
  }

  const slotMapBySeg: Record<SegmentKey, Map<string, TimeSlot>> = {
    infantil: new Map(SEGMENTS.infantil.slots.map((s) => [s.id, s])),
    fund1: new Map(SEGMENTS.fund1.slots.map((s) => [s.id, s])),
    fund2: new Map(SEGMENTS.fund2.slots.map((s) => [s.id, s])),
  };

  const occupantsByLocLow = new Map<string, SlotLocationOccupant[]>();

  for (const t of teachers) {
    const tAllLocs = getAllTeacherLocations(t);
    if (tAllLocs.length === 0) continue;

    // Garante que tags vinculadas ao professor ou a células entrem no universo de locais avaliados
    for (const loc of tAllLocs) {
      const low = loc.toLowerCase();
      if (!tagByLow.has(low)) {
        tagByLow.set(low, loc);
        uniqueTags.push(loc);
      }
    }

    for (const seg of SEGMENT_LIST) {
      if (!t.segments.includes(seg.key)) continue;
      const ids = t.availability[seg.key]?.[day] ?? [];
      for (const id of ids) {
        const slot = slotMapBySeg[seg.key].get(id);
        if (!slot || !slotsOverlap(targetSlot, slot)) continue;

        const cellLocs = getEffectiveSlotLocations(t, seg.key, day, slot.id);
        if (cellLocs.length === 0) continue;

        const isSameExactCell =
          targetSegment === seg.key && slot.id === targetSlot.id;

        for (const loc of cellLocs) {
          const low = loc.toLowerCase();
          const list = occupantsByLocLow.get(low) ?? [];
          list.push({
            teacher: t,
            segment: seg.key,
            slot,
            isSameExactCell,
          });
          occupantsByLocLow.set(low, list);
        }
      }
    }
  }

  const free: string[] = [];
  const occupied: SlotLocationOccupancy['occupied'] = [];
  const occupiedElsewhere: SlotLocationOccupancy['occupiedElsewhere'] = [];

  for (const loc of uniqueTags) {
    const occupants = occupantsByLocLow.get(loc.toLowerCase()) ?? [];
    if (occupants.length === 0) {
      free.push(loc);
    } else {
      const hasOtherSegment = occupants.some(
        (o) => !o.isSameExactCell
      );
      occupied.push({ location: loc, occupants, hasOtherSegment });
      if (occupants.every((o) => !o.isSameExactCell)) {
        occupiedElsewhere.push({ location: loc, occupants });
      }
    }
  }

  return { free, occupied, occupiedElsewhere };
}

export function countSegmentSlots(availability: AvailabilityMap, segment: SegmentKey): number {
  return DAYS.reduce((acc, day) => acc + (availability[segment]?.[day.key]?.length ?? 0), 0);
}

export function countTotalSlots(
  availability: AvailabilityMap,
  activeSegments: SegmentKey[]
): number {
  return activeSegments.reduce((acc, seg) => acc + countSegmentSlots(availability, seg), 0);
}

export function getDayLabel(dayKey: DayKey): string {
  return DAYS.find((d) => d.key === dayKey)?.label ?? dayKey;
}

export function getDayShort(dayKey: DayKey): string {
  return DAYS.find((d) => d.key === dayKey)?.short ?? dayKey;
}

export function cloneAvailability(av: AvailabilityMap): AvailabilityMap {
  return normalizeAvailability(av);
}

export function getOriginalAvailability(teacher: TeacherRecord): AvailabilityMap {
  return normalizeAvailability(teacher.originalAvailability ?? teacher.availability);
}

export function getOriginalSegments(teacher: TeacherRecord): SegmentKey[] {
  return teacher.originalSegments && teacher.originalSegments.length > 0
    ? [...teacher.originalSegments]
    : [...teacher.segments];
}

export function isAvailabilityEqual(a: AvailabilityMap, b: AvailabilityMap): boolean {
  for (const seg of SEGMENT_LIST) {
    for (const day of DAYS) {
      const listA = a[seg.key]?.[day.key] ?? [];
      const listB = b[seg.key]?.[day.key] ?? [];
      if (listA.length !== listB.length) return false;
      const setB = new Set(listB);
      if (listA.some((id) => !setB.has(id))) return false;
    }
  }
  return true;
}

export function isSegmentsEqual(a: SegmentKey[], b: SegmentKey[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((s) => setB.has(s));
}

export function isTeacherModifiedByAdmin(teacher: TeacherRecord): boolean {
  if (!teacher.originalAvailability) return Boolean(teacher.modifiedByAdmin);
  return (
    !isAvailabilityEqual(
      normalizeAvailability(teacher.availability),
      getOriginalAvailability(teacher)
    ) || !isSegmentsEqual(teacher.segments, getOriginalSegments(teacher))
  );
}

export interface PatioScheduleEntry {
  id: string;
  agrupada: string;
  day: DayKey;
  startMinutes: number;
  endMinutes: number;
  location: string;
  segment?: SegmentKey;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_PATIO_LOCATIONS: string[] = [
  'Pátio vermelho',
  'Alpendre',
  'Pátio',
  'Quadra',
  'Quadra, pátio vermelho e alpendre',
];

export function formatMinutesClock(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseClockToMinutes(hhmm: string): number | null {
  const match = String(hhmm ?? '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function isQuadraLocationName(loc?: string | null): boolean {
  const norm = normalizeLocationKey(String(loc ?? ''));
  return norm.includes('quadra');
}

export interface QuadraOccupantInfo {
  kind: 'teacher' | 'patio';
  label: string;
  detail: string;
  location: string;
  startMinutes: number;
  endMinutes: number;
}

export function findQuadraOccupantsAtTime(
  teachers: TeacherRecord[],
  patioEntries: PatioScheduleEntry[],
  day: DayKey,
  startMinutes: number,
  endMinutes: number,
  excludePatioId?: string
): { free: boolean; occupants: QuadraOccupantInfo[] } {
  const occupants: QuadraOccupantInfo[] = [];

  for (const t of teachers) {
    for (const seg of SEGMENT_LIST) {
      if (!t.segments.includes(seg.key)) continue;
      for (const slotId of t.availability[seg.key]?.[day] ?? []) {
        const slot = seg.slots.find((s) => s.id === slotId);
        if (!slot) continue;
        if (!(slot.startMinutes < endMinutes && startMinutes < slot.endMinutes)) {
          continue;
        }
        const effLocs = getEffectiveSlotLocations(t, seg.key, day, slotId);
        const quadraLoc = effLocs.find((l) => isQuadraLocationName(l));
        if (!quadraLoc) continue;
        const slotGroup = getSlotGroup(t, seg.key, day, slotId);
        occupants.push({
          kind: 'teacher',
          label: t.name,
          detail: `${t.subjects} • ${seg.shortName} (${slot.label})${slotGroup ? ` • ${slotGroup}` : ''}`,
          location: quadraLoc,
          startMinutes: slot.startMinutes,
          endMinutes: slot.endMinutes,
        });
      }
    }
  }

  for (const entry of patioEntries) {
    if (excludePatioId && entry.id === excludePatioId) continue;
    if (entry.day !== day) continue;
    if (!(entry.startMinutes < endMinutes && startMinutes < entry.endMinutes)) {
      continue;
    }
    if (!isQuadraLocationName(entry.location)) continue;
    occupants.push({
      kind: 'patio',
      label: `Pátio: Agrupada ${entry.agrupada}`,
      detail: `${entry.location} • ${formatMinutesClock(entry.startMinutes)}–${formatMinutesClock(entry.endMinutes)}`,
      location: entry.location,
      startMinutes: entry.startMinutes,
      endMinutes: entry.endMinutes,
    });
  }

  return { free: occupants.length === 0, occupants };
}

export interface AgrupadaClassOverlapInfo {
  teacher: TeacherRecord;
  segment: SegmentConfig;
  slot: TimeSlot;
  groupTag: string;
  locations: string[];
}

export function findAgrupadaClassOverlapsAtTime(
  teachers: TeacherRecord[],
  agrupada: string,
  day: DayKey,
  startMinutes: number,
  endMinutes: number
): AgrupadaClassOverlapInfo[] {
  const target = agrupada.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!target) return [];
  const results: AgrupadaClassOverlapInfo[] = [];

  for (const t of teachers) {
    for (const seg of SEGMENT_LIST) {
      if (!t.segments.includes(seg.key)) continue;
      for (const slotId of t.availability[seg.key]?.[day] ?? []) {
        const slot = seg.slots.find((s) => s.id === slotId);
        if (!slot) continue;
        if (!(slot.startMinutes < endMinutes && startMinutes < slot.endMinutes)) {
          continue;
        }
        const rawGroup = getSlotGroup(t, seg.key, day, slotId);
        if (!rawGroup) continue;
        const matchesAg = splitGroupTags(rawGroup).some((tag) => {
          const parsed = parseGroupTagParts(tag);
          return parsed.agrupada.toLowerCase() === target;
        });
        if (!matchesAg) continue;
        results.push({
          teacher: t,
          segment: seg,
          slot,
          groupTag: rawGroup,
          locations: getEffectiveSlotLocations(t, seg.key, day, slotId),
        });
      }
    }
  }
  return results;
}
