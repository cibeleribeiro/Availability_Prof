import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  type Firestore,
} from 'firebase/firestore';
import {
  DEFAULT_GROUP_SIGLAS,
  DEFAULT_LOCATION_TAGS,
  type DayKey,
  type SegmentKey,
  type TeacherRecord,
  cloneAvailability,
  createEmptyAvailability,
  getOriginalAvailability,
  getOriginalSegments,
  isAvailabilityEqual,
  isSegmentsEqual,
  makeSlotGroupKey,
  normalizeAvailability,
  normalizeSlotGroups,
} from '../data/schedules';

const LOCAL_STORAGE_KEY = 'gradedocente_teachers_v1';
const LOCAL_LOCATIONS_KEY = 'gradedocente_location_tags_v1';
const LOCAL_GROUP_SIGLAS_KEY = 'gradedocente_group_siglas_v1';
const ADMIN_PASS_STORAGE_KEY = 'gradedocente_admin_pass_v1';
const COLLECTION_NAME = 'teacher_availabilities';
const SETTINGS_COLLECTION = 'app_settings';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim(),
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;

function getDb(): Firestore | null {
  if (!isFirebaseConfigured) return null;
  if (!firestoreDb) {
    firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    firestoreDb = getFirestore(firebaseApp);
  }
  return firestoreDb;
}

export function getAdminPassword(): string {
  const custom = localStorage.getItem(ADMIN_PASS_STORAGE_KEY);
  if (custom && custom.trim().length > 0) return custom;
  const envPass = import.meta.env.VITE_ADMIN_PASSWORD?.trim();
  return envPass || 'coord2026';
}

export function setCustomAdminPassword(newPassword: string): void {
  localStorage.setItem(ADMIN_PASS_STORAGE_KEY, newPassword.trim());
}

function normalizeLocations(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const clean = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

function hydrateTeacherRecord(raw: TeacherRecord, idOverride?: string): TeacherRecord {
  const normalizedAv = normalizeAvailability(raw.availability);
  const originalAv = raw.originalAvailability
    ? normalizeAvailability(raw.originalAvailability)
    : cloneAvailability(normalizedAv);
  const originalSegs =
    raw.originalSegments && raw.originalSegments.length > 0
      ? [...raw.originalSegments]
      : [...raw.segments];
  const slotGroups = normalizeSlotGroups(raw.slotGroups);
  const originalSlotGroups = raw.originalSlotGroups
    ? normalizeSlotGroups(raw.originalSlotGroups)
    : { ...slotGroups };
  const slotLocations = normalizeSlotGroups(raw.slotLocations);
  const originalSlotLocations = raw.originalSlotLocations
    ? normalizeSlotGroups(raw.originalSlotLocations)
    : { ...slotLocations };

  return {
    ...raw,
    id: idOverride ?? raw.id,
    locations: normalizeLocations(raw.locations),
    groups: normalizeLocations(raw.groups),
    availability: normalizedAv,
    originalAvailability: originalAv,
    originalSegments: originalSegs,
    slotGroups,
    originalSlotGroups,
    slotLocations,
    originalSlotLocations,
    modifiedByAdmin:
      !isAvailabilityEqual(normalizedAv, originalAv) ||
      !isSegmentsEqual(raw.segments, originalSegs),
  };
}

function readLocalTeachers(): TeacherRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TeacherRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((t) => hydrateTeacherRecord(t));
  } catch {
    return [];
  }
}

function writeLocalTeachers(teachers: TeacherRecord[]): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(teachers));
  window.dispatchEvent(new CustomEvent('gradedocente-local-update'));
}

export function subscribeTeachers(
  onData: (teachers: TeacherRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getDb();

  if (db) {
    const q = query(collection(db, COLLECTION_NAME), orderBy('updatedAt', 'desc'));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: TeacherRecord[] = snapshot.docs.map((d) =>
          hydrateTeacherRecord(d.data() as TeacherRecord, d.id)
        );
        onData(list);
      },
      (error) => {
        console.error('Erro Firestore:', error);
        onError?.(error);
      }
    );
  }

  // Modo Local (localStorage com sincronização entre abas)
  const emit = () => {
    const list = readLocalTeachers().sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    onData(list);
  };

  emit();

  const onLocalEvent = () => emit();
  const onStorageEvent = (e: StorageEvent) => {
    if (e.key === LOCAL_STORAGE_KEY) emit();
  };

  window.addEventListener('gradedocente-local-update', onLocalEvent);
  window.addEventListener('storage', onStorageEvent);

  return () => {
    window.removeEventListener('gradedocente-local-update', onLocalEvent);
    window.removeEventListener('storage', onStorageEvent);
  };
}

export async function saveTeacher(
  input: Omit<TeacherRecord, 'id' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    createdAt?: string;
  },
  options?: { source?: 'teacher' | 'admin' }
): Promise<TeacherRecord> {
  const source = options?.source ?? 'teacher';
  const now = new Date().toISOString();
  const normalizedAv = normalizeAvailability(input.availability);

  let originalAvailability = normalizedAv;
  let originalSegments = [...input.segments];
  const slotGroups = normalizeSlotGroups(input.slotGroups);
  let originalSlotGroups = { ...slotGroups };
  const slotLocations = normalizeSlotGroups(input.slotLocations);
  let originalSlotLocations = { ...slotLocations };

  if (source === 'admin') {
    originalAvailability = input.originalAvailability
      ? normalizeAvailability(input.originalAvailability)
      : cloneAvailability(normalizedAv);
    originalSegments =
      input.originalSegments && input.originalSegments.length > 0
        ? [...input.originalSegments]
        : [...input.segments];
    originalSlotGroups = input.originalSlotGroups
      ? normalizeSlotGroups(input.originalSlotGroups)
      : { ...slotGroups };
    originalSlotLocations = input.originalSlotLocations
      ? normalizeSlotGroups(input.originalSlotLocations)
      : { ...slotLocations };
  } else {
    originalAvailability = cloneAvailability(normalizedAv);
    originalSegments = [...input.segments];
    originalSlotGroups = { ...slotGroups };
    originalSlotLocations = { ...slotLocations };
  }

  const record: TeacherRecord = {
    id: input.id || `prof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim(),
    subjects: input.subjects.trim(),
    contact: input.contact.trim(),
    notes: input.notes.trim(),
    locations: normalizeLocations(input.locations),
    groups: normalizeLocations(input.groups),
    segments: [...input.segments],
    availability: normalizedAv,
    originalSegments,
    originalAvailability,
    slotGroups,
    originalSlotGroups,
    slotLocations,
    originalSlotLocations,
    modifiedByAdmin:
      source === 'admin' &&
      (!isAvailabilityEqual(normalizedAv, originalAvailability) ||
        !isSegmentsEqual(input.segments, originalSegments)),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };

  const db = getDb();
  if (db) {
    await setDoc(doc(db, COLLECTION_NAME, record.id), record);
    return record;
  }

  const current = readLocalTeachers();
  const idx = current.findIndex((t) => t.id === record.id);
  if (idx >= 0) {
    current[idx] = record;
  } else {
    current.unshift(record);
  }
  writeLocalTeachers(current);
  return record;
}

export async function resetTeacherToOriginal(
  teacher: TeacherRecord
): Promise<TeacherRecord> {
  const originalAv = getOriginalAvailability(teacher);
  const originalSegs = getOriginalSegments(teacher);
  const originalGroups = normalizeSlotGroups(teacher.originalSlotGroups);
  const originalLocs = normalizeSlotGroups(teacher.originalSlotLocations);

  return saveTeacher(
    {
      ...teacher,
      segments: originalSegs,
      availability: originalAv,
      originalSegments: originalSegs,
      originalAvailability: originalAv,
      slotGroups: { ...originalGroups },
      originalSlotGroups: originalGroups,
      slotLocations: { ...originalLocs },
      originalSlotLocations: originalLocs,
    },
    { source: 'admin' }
  );
}

export async function moveTeacherSlot(
  teacher: TeacherRecord,
  fromSegment: SegmentKey,
  fromDay: DayKey,
  fromSlotId: string,
  toDay: DayKey,
  toSlotId: string,
  toSegment: SegmentKey = fromSegment
): Promise<TeacherRecord> {
  if (fromSegment === toSegment && fromDay === toDay && fromSlotId === toSlotId) {
    return teacher;
  }

  const nextAv = cloneAvailability(teacher.availability);
  nextAv[fromSegment][fromDay] = nextAv[fromSegment][fromDay].filter(
    (id) => id !== fromSlotId
  );
  if (!nextAv[toSegment][toDay].includes(toSlotId)) {
    nextAv[toSegment][toDay] = [...nextAv[toSegment][toDay], toSlotId];
  }

  const nextSegments = teacher.segments.includes(toSegment)
    ? [...teacher.segments]
    : [...teacher.segments, toSegment];

  // Move também a sigla do grupo e o local específico associados a esta aula, se houver
  const nextGroups = normalizeSlotGroups(teacher.slotGroups);
  const nextSlotLocs = normalizeSlotGroups(teacher.slotLocations);
  const fromKey = makeSlotGroupKey(fromSegment, fromDay, fromSlotId);
  const toKey = makeSlotGroupKey(toSegment, toDay, toSlotId);
  if (nextGroups[fromKey]) {
    if (!nextGroups[toKey]) {
      nextGroups[toKey] = nextGroups[fromKey];
    }
    delete nextGroups[fromKey];
  }
  if (nextSlotLocs[fromKey]) {
    if (!nextSlotLocs[toKey]) {
      nextSlotLocs[toKey] = nextSlotLocs[fromKey];
    }
    delete nextSlotLocs[fromKey];
  }

  return saveTeacher(
    {
      ...teacher,
      segments: nextSegments,
      availability: nextAv,
      slotGroups: nextGroups,
      slotLocations: nextSlotLocs,
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function addTeacherSlot(
  teacher: TeacherRecord,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): Promise<TeacherRecord> {
  const nextAv = cloneAvailability(teacher.availability);
  if (!nextAv[segment][day].includes(slotId)) {
    nextAv[segment][day] = [...nextAv[segment][day], slotId];
  }
  const nextSegments = teacher.segments.includes(segment)
    ? [...teacher.segments]
    : [...teacher.segments, segment];

  return saveTeacher(
    {
      ...teacher,
      segments: nextSegments,
      availability: nextAv,
      slotGroups: normalizeSlotGroups(teacher.slotGroups),
      slotLocations: normalizeSlotGroups(teacher.slotLocations),
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function removeTeacherSlot(
  teacher: TeacherRecord,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): Promise<TeacherRecord> {
  const nextAv = cloneAvailability(teacher.availability);
  nextAv[segment][day] = nextAv[segment][day].filter((id) => id !== slotId);

  const key = makeSlotGroupKey(segment, day, slotId);
  const nextGroups = normalizeSlotGroups(teacher.slotGroups);
  delete nextGroups[key];
  const nextSlotLocs = normalizeSlotGroups(teacher.slotLocations);
  delete nextSlotLocs[key];

  return saveTeacher(
    {
      ...teacher,
      availability: nextAv,
      slotGroups: nextGroups,
      slotLocations: nextSlotLocs,
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function permanentlyDeleteTeacherSlot(
  teacher: TeacherRecord,
  segment: SegmentKey,
  day: DayKey,
  slotId: string
): Promise<TeacherRecord> {
  const nextAv = cloneAvailability(teacher.availability);
  nextAv[segment][day] = nextAv[segment][day].filter((id) => id !== slotId);

  const nextOriginalAv = cloneAvailability(getOriginalAvailability(teacher));
  nextOriginalAv[segment][day] = nextOriginalAv[segment][day].filter(
    (id) => id !== slotId
  );

  const key = makeSlotGroupKey(segment, day, slotId);
  const nextGroups = normalizeSlotGroups(teacher.slotGroups);
  delete nextGroups[key];
  const nextOriginalGroups = normalizeSlotGroups(teacher.originalSlotGroups);
  delete nextOriginalGroups[key];
  const nextSlotLocs = normalizeSlotGroups(teacher.slotLocations);
  delete nextSlotLocs[key];
  const nextOriginalLocs = normalizeSlotGroups(teacher.originalSlotLocations);
  delete nextOriginalLocs[key];

  return saveTeacher(
    {
      ...teacher,
      availability: nextAv,
      slotGroups: nextGroups,
      slotLocations: nextSlotLocs,
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: nextOriginalAv,
      originalSlotGroups: nextOriginalGroups,
      originalSlotLocations: nextOriginalLocs,
    },
    { source: 'admin' }
  );
}

export async function setTeacherSlotGroup(
  teacher: TeacherRecord,
  segment: SegmentKey,
  day: DayKey,
  slotId: string,
  sigla: string
): Promise<TeacherRecord> {
  const clean = sigla.trim().replace(/\s+/g, ' ');
  const key = makeSlotGroupKey(segment, day, slotId);
  const nextGroups = normalizeSlotGroups(teacher.slotGroups);

  if (clean) {
    nextGroups[key] = clean;
    // Garante que a sigla também fique disponível no catálogo da página
    await addGroupSigla(clean);
  } else {
    delete nextGroups[key];
  }

  return saveTeacher(
    {
      ...teacher,
      slotGroups: nextGroups,
      slotLocations: normalizeSlotGroups(teacher.slotLocations),
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function setTeacherSlotLocation(
  teacher: TeacherRecord,
  segment: SegmentKey,
  day: DayKey,
  slotId: string,
  locationName: string
): Promise<TeacherRecord> {
  const clean = locationName.trim().replace(/\s+/g, ' ');
  const key = makeSlotGroupKey(segment, day, slotId);
  const nextSlotLocs = normalizeSlotGroups(teacher.slotLocations);

  if (clean) {
    nextSlotLocs[key] = clean;
    await addCustomLocationTag(clean);
  } else {
    delete nextSlotLocs[key];
  }

  return saveTeacher(
    {
      ...teacher,
      slotGroups: normalizeSlotGroups(teacher.slotGroups),
      slotLocations: nextSlotLocs,
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function updateTeacherLocations(
  teacher: TeacherRecord,
  locations: string[]
): Promise<TeacherRecord> {
  return saveTeacher(
    {
      ...teacher,
      locations: normalizeLocations(locations),
      slotGroups: normalizeSlotGroups(teacher.slotGroups),
      slotLocations: normalizeSlotGroups(teacher.slotLocations),
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

export async function updateTeacherGroups(
  teacher: TeacherRecord,
  groups: string[]
): Promise<TeacherRecord> {
  const normalized = normalizeLocations(groups);
  for (const g of normalized) {
    await addGroupSigla(g);
  }
  return saveTeacher(
    {
      ...teacher,
      groups: normalized,
      slotGroups: normalizeSlotGroups(teacher.slotGroups),
      slotLocations: normalizeSlotGroups(teacher.slotLocations),
      originalSegments: getOriginalSegments(teacher),
      originalAvailability: getOriginalAvailability(teacher),
      originalSlotGroups: teacher.originalSlotGroups ?? {},
      originalSlotLocations: teacher.originalSlotLocations ?? {},
    },
    { source: 'admin' }
  );
}

const LOCAL_EXCLUDED_LOCATIONS_KEY = 'gradedocente_excluded_location_tags_v1';

function readLocalCustomTags(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeLocations(parsed) : [];
  } catch {
    return [];
  }
}

function writeLocalCustomTags(tags: string[]): void {
  localStorage.setItem(LOCAL_LOCATIONS_KEY, JSON.stringify(normalizeLocations(tags)));
  window.dispatchEvent(new CustomEvent('gradedocente-tags-update'));
}

function readLocalExcludedTags(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_EXCLUDED_LOCATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeLocations(parsed) : [];
  } catch {
    return [];
  }
}

function writeLocalExcludedTags(tags: string[]): void {
  localStorage.setItem(
    LOCAL_EXCLUDED_LOCATIONS_KEY,
    JSON.stringify(normalizeLocations(tags))
  );
  window.dispatchEvent(new CustomEvent('gradedocente-tags-update'));
}

export function mergeWithDefaultLocationTags(
  customTags: string[],
  excludedDefaultTags: string[] = readLocalExcludedTags()
): string[] {
  const excludedSet = new Set(
    excludedDefaultTags.map((t) => t.trim().toLowerCase())
  );
  const activeDefaults = DEFAULT_LOCATION_TAGS.filter(
    (t) => !excludedSet.has(t.trim().toLowerCase())
  );
  return normalizeLocations([...activeDefaults, ...customTags]);
}

export function subscribeLocationTags(
  onData: (allTags: string[], customTags: string[]) => void
): () => void {
  const db = getDb();

  if (db) {
    const ref = doc(db, SETTINGS_COLLECTION, 'location_tags');
    return onSnapshot(
      ref,
      (snap) => {
        const data = snap.data() as
          | { customTags?: string[]; excludedDefaultTags?: string[] }
          | undefined;
        const custom = normalizeLocations(data?.customTags ?? []);
        const excluded = Array.isArray(data?.excludedDefaultTags)
          ? normalizeLocations(data.excludedDefaultTags)
          : readLocalExcludedTags();
        if (Array.isArray(data?.excludedDefaultTags)) {
          localStorage.setItem(
            LOCAL_EXCLUDED_LOCATIONS_KEY,
            JSON.stringify(excluded)
          );
        }
        onData(mergeWithDefaultLocationTags(custom, excluded), custom);
      },
      () => {
        const custom = readLocalCustomTags();
        const excluded = readLocalExcludedTags();
        onData(mergeWithDefaultLocationTags(custom, excluded), custom);
      }
    );
  }

  const emit = () => {
    const custom = readLocalCustomTags();
    const excluded = readLocalExcludedTags();
    onData(mergeWithDefaultLocationTags(custom, excluded), custom);
  };

  emit();

  const onLocalEvent = () => emit();
  const onStorageEvent = (e: StorageEvent) => {
    if (
      e.key === LOCAL_LOCATIONS_KEY ||
      e.key === LOCAL_EXCLUDED_LOCATIONS_KEY
    ) {
      emit();
    }
  };

  window.addEventListener('gradedocente-tags-update', onLocalEvent);
  window.addEventListener('storage', onStorageEvent);

  return () => {
    window.removeEventListener('gradedocente-tags-update', onLocalEvent);
    window.removeEventListener('storage', onStorageEvent);
  };
}

export async function addCustomLocationTag(tag: string): Promise<string[]> {
  const clean = tag.trim().replace(/\s+/g, ' ');
  if (!clean) return readLocalCustomTags();

  const low = clean.toLowerCase();
  const nextExcluded = readLocalExcludedTags().filter(
    (t) => t.toLowerCase() !== low
  );
  writeLocalExcludedTags(nextExcluded);

  const current = readLocalCustomTags();
  const isDefault = DEFAULT_LOCATION_TAGS.some(
    (d) => d.trim().toLowerCase() === low
  );
  const next = isDefault
    ? current.filter((t) => t.toLowerCase() !== low)
    : normalizeLocations([...current, clean]);
  writeLocalCustomTags(next);

  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'location_tags'),
      {
        customTags: next,
        excludedDefaultTags: nextExcluded,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }
  return next;
}

export async function removeCustomLocationTag(tag: string): Promise<string[]> {
  return removeLocationTag(tag);
}

export async function removeLocationTag(
  tag: string,
  teachersToClean?: TeacherRecord[]
): Promise<string[]> {
  const target = tag.trim().toLowerCase();
  if (!target) return readLocalCustomTags();

  const nextCustom = readLocalCustomTags().filter(
    (t) => t.toLowerCase() !== target
  );
  writeLocalCustomTags(nextCustom);

  const matchingDefault = DEFAULT_LOCATION_TAGS.find(
    (d) => d.trim().toLowerCase() === target
  );
  const currentExcluded = readLocalExcludedTags();
  const nextExcluded = matchingDefault
    ? normalizeLocations([...currentExcluded, matchingDefault])
    : currentExcluded;
  writeLocalExcludedTags(nextExcluded);

  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'location_tags'),
      {
        customTags: nextCustom,
        excludedDefaultTags: nextExcluded,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  if (teachersToClean && teachersToClean.length > 0) {
    const affected = teachersToClean.filter(
      (t) =>
        (t.locations ?? []).some((loc) => loc.trim().toLowerCase() === target) ||
        Object.values(t.slotLocations ?? {}).some(
          (loc) => loc.trim().toLowerCase() === target
        )
    );
    for (const t of affected) {
      const remaining = (t.locations ?? []).filter(
        (loc) => loc.trim().toLowerCase() !== target
      );
      const nextSlotLocs = normalizeSlotGroups(t.slotLocations);
      for (const [k, v] of Object.entries(nextSlotLocs)) {
        if (v.trim().toLowerCase() === target) {
          delete nextSlotLocs[k];
        }
      }
      await saveTeacher(
        {
          ...t,
          locations: remaining,
          slotLocations: nextSlotLocs,
          slotGroups: normalizeSlotGroups(t.slotGroups),
          originalSegments: getOriginalSegments(t),
          originalAvailability: getOriginalAvailability(t),
          originalSlotGroups: t.originalSlotGroups ?? {},
          originalSlotLocations: t.originalSlotLocations ?? {},
        },
        { source: 'admin' }
      );
    }
  }

  return nextCustom;
}

export async function restoreDefaultLocationTags(): Promise<void> {
  writeLocalExcludedTags([]);
  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'location_tags'),
      {
        excludedDefaultTags: [],
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }
}

const LOCAL_ENABLED_GROUP_SIGLAS_KEY = 'gradedocente_enabled_group_siglas_v1';

function readLocalGroupSiglas(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_GROUP_SIGLAS_KEY);
    if (raw === null) return [...DEFAULT_GROUP_SIGLAS];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeLocations(parsed) : [...DEFAULT_GROUP_SIGLAS];
  } catch {
    return [...DEFAULT_GROUP_SIGLAS];
  }
}

function writeLocalGroupSiglas(siglas: string[]): void {
  localStorage.setItem(
    LOCAL_GROUP_SIGLAS_KEY,
    JSON.stringify(normalizeLocations(siglas))
  );
  window.dispatchEvent(new CustomEvent('gradedocente-siglas-update'));
}

function readLocalEnabledGroupSiglas(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_ENABLED_GROUP_SIGLAS_KEY);
    if (raw === null) return readLocalGroupSiglas();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeLocations(parsed) : readLocalGroupSiglas();
  } catch {
    return readLocalGroupSiglas();
  }
}

function writeLocalEnabledGroupSiglas(siglas: string[]): void {
  localStorage.setItem(
    LOCAL_ENABLED_GROUP_SIGLAS_KEY,
    JSON.stringify(normalizeLocations(siglas))
  );
  window.dispatchEvent(new CustomEvent('gradedocente-siglas-update'));
}

export function subscribeGroupSiglas(
  onData: (siglas: string[]) => void
): () => void {
  const db = getDb();

  if (db) {
    const ref = doc(db, SETTINGS_COLLECTION, 'group_siglas');
    return onSnapshot(
      ref,
      (snap) => {
        const data = snap.data() as { siglas?: string[] } | undefined;
        if (data && Array.isArray(data.siglas)) {
          onData(normalizeLocations(data.siglas));
        } else {
          onData(readLocalGroupSiglas());
        }
      },
      () => {
        onData(readLocalGroupSiglas());
      }
    );
  }

  const emit = () => {
    onData(readLocalGroupSiglas());
  };

  emit();

  const onLocalEvent = () => emit();
  const onStorageEvent = (e: StorageEvent) => {
    if (e.key === LOCAL_GROUP_SIGLAS_KEY) emit();
  };

  window.addEventListener('gradedocente-siglas-update', onLocalEvent);
  window.addEventListener('storage', onStorageEvent);

  return () => {
    window.removeEventListener('gradedocente-siglas-update', onLocalEvent);
    window.removeEventListener('storage', onStorageEvent);
  };
}

export function subscribeEnabledGroupSiglas(
  onData: (siglas: string[]) => void
): () => void {
  const db = getDb();

  if (db) {
    const ref = doc(db, SETTINGS_COLLECTION, 'group_siglas');
    return onSnapshot(
      ref,
      (snap) => {
        const data = snap.data() as
          | { siglas?: string[]; enabledSiglas?: string[] }
          | undefined;
        if (data && Array.isArray(data.enabledSiglas)) {
          onData(normalizeLocations(data.enabledSiglas));
        } else if (data && Array.isArray(data.siglas)) {
          onData(normalizeLocations(data.siglas));
        } else {
          onData(readLocalEnabledGroupSiglas());
        }
      },
      () => {
        onData(readLocalEnabledGroupSiglas());
      }
    );
  }

  const emit = () => {
    onData(readLocalEnabledGroupSiglas());
  };

  emit();

  const onLocalEvent = () => emit();
  const onStorageEvent = (e: StorageEvent) => {
    if (
      e.key === LOCAL_ENABLED_GROUP_SIGLAS_KEY ||
      e.key === LOCAL_GROUP_SIGLAS_KEY
    ) {
      emit();
    }
  };

  window.addEventListener('gradedocente-siglas-update', onLocalEvent);
  window.addEventListener('storage', onStorageEvent);

  return () => {
    window.removeEventListener('gradedocente-siglas-update', onLocalEvent);
    window.removeEventListener('storage', onStorageEvent);
  };
}

export async function setEnabledGroupSiglas(siglas: string[]): Promise<string[]> {
  const next = normalizeLocations(siglas);
  writeLocalEnabledGroupSiglas(next);

  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { enabledSiglas: next, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }
  return next;
}

export async function addGroupSigla(sigla: string): Promise<string[]> {
  const clean = sigla.trim().replace(/\s+/g, ' ');
  if (!clean) return readLocalGroupSiglas();

  const current = readLocalGroupSiglas();
  const next = normalizeLocations([...current, clean]);
  const currentEnabled = readLocalEnabledGroupSiglas();
  const nextEnabled = normalizeLocations([...currentEnabled, clean]);
  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }
  return next;
}

export async function removeGroupSigla(sigla: string): Promise<string[]> {
  const target = sigla.trim().toLowerCase();
  const next = readLocalGroupSiglas().filter((s) => s.toLowerCase() !== target);
  const nextEnabled = readLocalEnabledGroupSiglas().filter(
    (s) => s.toLowerCase() !== target
  );
  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }
  return next;
}

export async function deleteTeacher(id: string): Promise<void> {
  const db = getDb();
  if (db) {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
    return;
  }

  const next = readLocalTeachers().filter((t) => t.id !== id);
  writeLocalTeachers(next);
}

export async function importTeachersBatch(records: TeacherRecord[]): Promise<number> {
  let count = 0;
  for (const r of records) {
    if (!r.name || !Array.isArray(r.segments)) continue;
    const hasOriginal = Boolean(r.originalAvailability);
    await saveTeacher(
      {
        id: r.id,
        name: r.name,
        subjects: r.subjects || '',
        contact: r.contact || '',
        notes: r.notes || '',
        locations: normalizeLocations(r.locations),
        groups: normalizeLocations(r.groups),
        slotGroups: normalizeSlotGroups(r.slotGroups),
        originalSlotGroups: r.originalSlotGroups
          ? normalizeSlotGroups(r.originalSlotGroups)
          : undefined,
        slotLocations: normalizeSlotGroups(r.slotLocations),
        originalSlotLocations: r.originalSlotLocations
          ? normalizeSlotGroups(r.originalSlotLocations)
          : undefined,
        segments: r.segments,
        availability: normalizeAvailability(r.availability),
        originalSegments: r.originalSegments,
        originalAvailability: r.originalAvailability
          ? normalizeAvailability(r.originalAvailability)
          : undefined,
        createdAt: r.createdAt,
      },
      { source: hasOriginal ? 'admin' : 'teacher' }
    );
    count++;
  }
  return count;
}

export async function seedDemoTeachers(): Promise<void> {
  const now = new Date().toISOString();

  const avAna = createEmptyAvailability();
  avAna.infantil.seg = ['infantil_0815_0845', 'infantil_0845_0915', 'infantil_0915_0945', 'infantil_1020_1100'];
  avAna.infantil.ter = ['infantil_0815_0845', 'infantil_0855_0925', 'infantil_0930_1000'];
  avAna.infantil.qua = ['infantil_0845_0915', 'infantil_0855_0925', 'infantil_1010_1050']; // exemplo com sobreposição!
  avAna.infantil.qui = ['infantil_0920_0950', 'infantil_0950_1020', 'infantil_1050_1130'];

  const avBruno = createEmptyAvailability();
  avBruno.fund1.seg = ['fund1_0810_0850', 'fund1_0855_0935', 'fund1_0940_1020'];
  avBruno.fund1.qua = ['fund1_0810_0850', 'fund1_0855_0935', 'fund1_1025_1105', 'fund1_1110_1150'];
  avBruno.fund1.sex = ['fund1_0810_0850', 'fund1_0855_0935', 'fund1_0940_1020'];
  avBruno.fund2.ter = ['fund2_0800_0850', 'fund2_0850_0940', 'fund2_1020_1110'];
  avBruno.fund2.qui = ['fund2_0800_0850', 'fund2_0850_0940', 'fund2_1110_1200'];
  avBruno.fund2.qua = ['fund2_1350_1440', 'fund2_1440_1530'];

  const avCarla = createEmptyAvailability();
  avCarla.fund2.seg = ['fund2_0800_0850', 'fund2_0850_0940', 'fund2_1020_1110', 'fund2_1110_1200'];
  avCarla.fund2.ter = ['fund2_0800_0850', 'fund2_0850_0940', 'fund2_1200_1250'];
  avCarla.fund2.qua = ['fund2_0800_0850', 'fund2_1020_1110', 'fund2_1350_1440', 'fund2_1440_1530'];
  avCarla.fund2.sex = ['fund2_0850_0940', 'fund2_1020_1110', 'fund2_1110_1200'];

  const demo: TeacherRecord[] = [
    {
      id: 'demo_ana_beatriz',
      name: 'Ana Beatriz Silva',
      subjects: 'Música / Arte',
      contact: '(11) 99812-3456',
      notes: 'Disponível para oficinas na quarta-feira; horários marcados com sobreposição são alternativas de encaixe.',
      locations: ['Música', 'Artes'],
      segments: ['infantil'],
      availability: avAna,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_bruno_costa',
      name: 'Bruno Henrique Costa',
      subjects: 'Educação Física',
      contact: '(11) 99744-8821',
      notes: 'Atua no Fundamental I e II. Pode fazer o Dia de Dobra na quarta à tarde.',
      locations: ['Quadra, pátio vermelho e alpendre'],
      segments: ['fund1', 'fund2'],
      availability: avBruno,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_carla_mendes',
      name: 'Carla Mendes Oliveira',
      subjects: 'Matemática',
      contact: 'carla.mendes@escola.edu.br',
      notes: 'Preferência por aulas geminadas no Fundamental II.',
      locations: ['Matemática'],
      segments: ['fund2'],
      availability: avCarla,
      createdAt: now,
      updatedAt: now,
    },
  ];

  await importTeachersBatch(demo);
}
