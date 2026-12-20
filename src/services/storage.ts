import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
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
  NO_GROUP_SLOT_VALUE,
  NO_ROOM_SLOT_VALUE,
  type DayKey,
  type PatioScheduleEntry,
  type SegmentKey,
  type SlotGroupMap,
  type TeacherRecord,
  cloneAvailability,
  createEmptyAvailability,
  findTeacherMoveConflict,
  getOriginalAvailability,
  getOriginalSegments,
  isAvailabilityEqual,
  isNoGroupTag,
  isNoRoomLocation,
  isSegmentsEqual,
  makeSlotGroupKey,
  normalizeAvailability,
  normalizeSlotGroups,
  parseGroupTagParts,
  replaceAgrupadaInTag,
  replaceGrupoInTag,
  splitGroupTags,
} from '../data/schedules';

const LOCAL_STORAGE_KEY = 'gradedocente_teachers_v1';
const LOCAL_LOCATIONS_KEY = 'gradedocente_location_tags_v1';
const LOCAL_GROUP_SIGLAS_KEY = 'gradedocente_group_siglas_v1';
const LOCAL_ADMIN_PREFS_KEY = 'gradedocente_admin_prefs_v1';
const LOCAL_PATIO_SCHEDULES_KEY = 'gradedocente_patio_schedules_v1';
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

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function ensureNonEmptySegments(
  segments: SegmentKey[] | undefined,
  availability: TeacherRecord['availability'],
  originalSegments?: SegmentKey[]
): SegmentKey[] {
  const validKeys: SegmentKey[] = ['infantil', 'fund1', 'fund2'];
  const segList = Array.isArray(segments) ? segments : [];
  const unique = validKeys.filter((s) => segList.includes(s));
  if (unique.length > 0) return unique;

  const fromAvailability = validKeys.filter((seg) =>
    Object.values(availability[seg] ?? {}).some((slots) => slots.length > 0)
  );
  if (fromAvailability.length > 0) return fromAvailability;

  if (Array.isArray(originalSegments)) {
    const fromOrig = validKeys.filter((s) => originalSegments.includes(s));
    if (fromOrig.length > 0) return fromOrig;
  }

  return ['infantil'];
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
    if (!clean || isNoRoomLocation(clean) || isNoGroupTag(clean)) continue;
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

const FIRESTORE_MIGRATED_KEY = 'gradedocente_firestore_bootstrapped_v1';

export function getUnsyncedLocalSummary(cloudTeachers: TeacherRecord[]): {
  unsyncedTeachers: TeacherRecord[];
  localCustomTagsCount: number;
  localGroupSiglasCount: number;
} {
  const cloudIds = new Set(cloudTeachers.map((t) => t.id));
  const localTeachers = readLocalTeachers();
  return {
    unsyncedTeachers: localTeachers.filter(
      (t) => Boolean(t.id) && !cloudIds.has(t.id)
    ),
    localCustomTagsCount: readLocalCustomTags().length,
    localGroupSiglasCount: readLocalGroupSiglas().length,
  };
}

export async function syncLocalBackupToFirestore(options?: {
  existingCloudIds?: Set<string>;
}): Promise<{ imported: number; skippedInvalid: number; failed: number }> {
  const db = getDb();
  if (!db) return { imported: 0, skippedInvalid: 0, failed: 0 };

  const localTeachers = readLocalTeachers();
  let imported = 0;
  let skippedInvalid = 0;
  let failed = 0;

  for (const r of localTeachers) {
    if (options?.existingCloudIds?.has(r.id)) continue;
    const cleanName = String(r.name ?? '').trim();
    if (cleanName.length < 2) {
      skippedInvalid++;
      continue;
    }
    try {
      const hasOriginal = Boolean(r.originalAvailability);
      await saveTeacher(
        {
          id: r.id,
          name: cleanName,
          subjects: String(r.subjects || ''),
          contact: String(r.contact || ''),
          notes: String(r.notes || ''),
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
          segments: Array.isArray(r.segments) ? r.segments : [],
          availability: normalizeAvailability(r.availability),
          originalSegments: r.originalSegments,
          originalAvailability: r.originalAvailability
            ? normalizeAvailability(r.originalAvailability)
            : undefined,
          createdAt: r.createdAt,
        },
        { source: hasOriginal ? 'admin' : 'teacher' }
      );
      imported++;
    } catch (err) {
      console.error('Erro ao sincronizar professor local para Firestore:', r.name, err);
      failed++;
    }
  }

  const customTags = readLocalCustomTags();
  const excludedTags = readLocalExcludedTags();
  if (customTags.length > 0 || excludedTags.length > 0) {
    const locRef = doc(db, SETTINGS_COLLECTION, 'location_tags');
    const existingLocSnap = await getDoc(locRef);
    const existingData = existingLocSnap.data() as
      | { customTags?: string[]; excludedDefaultTags?: string[] }
      | undefined;
    const mergedCustom = normalizeLocations([
      ...(existingData?.customTags ?? []),
      ...customTags,
    ]);
    const mergedExcluded = normalizeLocations([
      ...(existingData?.excludedDefaultTags ?? []),
      ...excludedTags,
    ]);
    await setDoc(
      locRef,
      {
        customTags: mergedCustom,
        excludedDefaultTags: mergedExcluded,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  const groupSiglas = readLocalGroupSiglas();
  const enabledGroupSiglas = readLocalEnabledGroupSiglas();
  if (groupSiglas.length > 0 || enabledGroupSiglas.length > 0) {
    const sigRef = doc(db, SETTINGS_COLLECTION, 'group_siglas');
    const existingSigSnap = await getDoc(sigRef);
    const existingData = existingSigSnap.data() as
      | { siglas?: string[]; enabledSiglas?: string[] }
      | undefined;
    const mergedSiglas = normalizeLocations([
      ...(existingData?.siglas ?? []),
      ...groupSiglas,
    ]);
    const mergedEnabled = normalizeLocations([
      ...(existingData?.enabledSiglas ?? []),
      ...enabledGroupSiglas,
    ]);
    await setDoc(
      sigRef,
      {
        siglas: mergedSiglas,
        enabledSiglas: mergedEnabled,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  if (failed === 0) {
    localStorage.setItem(FIRESTORE_MIGRATED_KEY, '1');
  }
  return { imported, skippedInvalid, failed };
}

async function syncLocalDataToFirestoreIfNeeded(): Promise<void> {
  const db = getDb();
  if (!db) return;
  if (localStorage.getItem(FIRESTORE_MIGRATED_KEY) === '1') return;
  const result = await syncLocalBackupToFirestore();
  if (result.failed > 0) {
    localStorage.removeItem(FIRESTORE_MIGRATED_KEY);
  }
}

export function subscribeTeachers(
  onData: (teachers: TeacherRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getDb();

  if (db) {
    const q = query(collection(db, COLLECTION_NAME), orderBy('updatedAt', 'desc'));
    let migrationAttempted = false;
    return onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.empty && !migrationAttempted) {
          migrationAttempted = true;
          const hasAnyLocalData =
            readLocalTeachers().length > 0 ||
            readLocalCustomTags().length > 0 ||
            readLocalGroupSiglas().length > 0;
          if (
            localStorage.getItem(FIRESTORE_MIGRATED_KEY) !== '1' &&
            hasAnyLocalData
          ) {
            void syncLocalDataToFirestoreIfNeeded().catch((err) => {
              localStorage.removeItem(FIRESTORE_MIGRATED_KEY);
              console.error('Erro ao migrar dados locais para Firestore:', err);
            });
            return;
          }
        }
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

  const normalizedSegments = ensureNonEmptySegments(
    input.segments,
    normalizedAv,
    input.originalSegments
  );

  let originalAvailability = normalizedAv;
  let originalSegments = [...normalizedSegments];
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
        : [...normalizedSegments];
    originalSlotGroups = input.originalSlotGroups
      ? normalizeSlotGroups(input.originalSlotGroups)
      : { ...slotGroups };
    originalSlotLocations = input.originalSlotLocations
      ? normalizeSlotGroups(input.originalSlotLocations)
      : { ...slotLocations };
  } else {
    originalAvailability = cloneAvailability(normalizedAv);
    originalSegments = [...normalizedSegments];
    originalSlotGroups = { ...slotGroups };
    originalSlotLocations = { ...slotLocations };
  }

  const cleanName = String(input.name ?? '').trim();
  const safeName = cleanName.length >= 2 ? cleanName.slice(0, 120) : cleanName || 'Professor';

  const record: TeacherRecord = stripUndefinedDeep({
    id: input.id || `prof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: safeName,
    subjects: String(input.subjects ?? '').trim(),
    contact: String(input.contact ?? '').trim(),
    notes: String(input.notes ?? '').trim(),
    locations: normalizeLocations(input.locations),
    groups: normalizeLocations(input.groups),
    segments: normalizedSegments,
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
        !isSegmentsEqual(normalizedSegments, originalSegments)),
    createdAt: input.createdAt || now,
    updatedAt: now,
  });

  const db = getDb();
  if (db) {
    if (record.name.length < 2) {
      throw new Error('Nome do professor deve ter pelo menos 2 caracteres.');
    }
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

  if (
    findTeacherMoveConflict(
      teacher.availability,
      fromSegment,
      fromDay,
      fromSlotId,
      toSegment,
      toDay,
      toSlotId
    )
  ) {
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
  const hasDefaultGroups = normalizeLocations(teacher.groups).length > 0;

  if (clean === NO_GROUP_SLOT_VALUE || (clean && isNoGroupTag(clean))) {
    if (hasDefaultGroups) {
      nextGroups[key] = NO_GROUP_SLOT_VALUE;
    } else {
      delete nextGroups[key];
    }
  } else if (clean) {
    const parts = splitGroupTags(clean);
    const dedupedParts = normalizeLocations(parts);
    nextGroups[key] = dedupedParts.join(', ');
    const knownLower = new Set(
      readLocalGroupSiglas().map((s) => s.trim().toLowerCase())
    );
    // Garante que cada sigla nova fique disponível no catálogo da página
    for (const part of dedupedParts) {
      if (!knownLower.has(part.toLowerCase())) {
        await addGroupSigla(part);
      }
    }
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
  const hasRealDefaultLoc = normalizeLocations(teacher.locations).length > 0;

  if (clean === NO_ROOM_SLOT_VALUE || (clean && isNoRoomLocation(clean))) {
    if (hasRealDefaultLoc) {
      nextSlotLocs[key] = NO_ROOM_SLOT_VALUE;
    } else {
      delete nextSlotLocs[key];
    }
  } else if (clean) {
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
  groups: string[],
  slotGroupsOverride?: SlotGroupMap
): Promise<TeacherRecord> {
  const normalized = normalizeLocations(groups);
  for (const g of normalized) {
    await addGroupSigla(g);
  }
  const nextSlotGroups = normalizeSlotGroups(slotGroupsOverride ?? teacher.slotGroups);
  if (normalized.length === 0) {
    for (const [k, v] of Object.entries(nextSlotGroups)) {
      if (isNoGroupTag(v)) {
        delete nextSlotGroups[k];
      }
    }
  }
  return saveTeacher(
    {
      ...teacher,
      groups: normalized,
      slotGroups: nextSlotGroups,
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
    let seededTags = false;
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists() && !seededTags) {
          seededTags = true;
          const localCustom = readLocalCustomTags();
          const localExcluded = readLocalExcludedTags();
          if (localCustom.length > 0 || localExcluded.length > 0) {
            void setDoc(
              ref,
              {
                customTags: localCustom,
                excludedDefaultTags: localExcluded,
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            ).catch((err) => console.error('Erro ao enviar tags locais:', err));
          }
        }
        const data = snap.data() as
          | { customTags?: string[]; excludedDefaultTags?: string[] }
          | undefined;
        const custom = snap.exists()
          ? normalizeLocations(data?.customTags ?? [])
          : readLocalCustomTags();
        const excluded = Array.isArray(data?.excludedDefaultTags)
          ? normalizeLocations(data.excludedDefaultTags)
          : readLocalExcludedTags();
        if (snap.exists()) {
          localStorage.setItem(LOCAL_LOCATIONS_KEY, JSON.stringify(custom));
          if (Array.isArray(data?.excludedDefaultTags)) {
            localStorage.setItem(
              LOCAL_EXCLUDED_LOCATIONS_KEY,
              JSON.stringify(excluded)
            );
          }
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
  if (!clean || isNoRoomLocation(clean)) return readLocalCustomTags();

  const low = clean.toLowerCase();
  const db = getDb();

  let baseCustom = readLocalCustomTags();
  let baseExcluded = readLocalExcludedTags();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'location_tags'));
      const data = snap.data() as
        | { customTags?: string[]; excludedDefaultTags?: string[] }
        | undefined;
      if (Array.isArray(data?.customTags)) {
        baseCustom = normalizeLocations([...data.customTags, ...baseCustom]);
      }
      if (Array.isArray(data?.excludedDefaultTags)) {
        baseExcluded = normalizeLocations(data.excludedDefaultTags);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const nextExcluded = baseExcluded.filter((t) => t.toLowerCase() !== low);
  writeLocalExcludedTags(nextExcluded);

  const isDefault = DEFAULT_LOCATION_TAGS.some(
    (d) => d.trim().toLowerCase() === low
  );
  const next = isDefault
    ? baseCustom.filter((t) => t.toLowerCase() !== low)
    : normalizeLocations([...baseCustom, clean]);
  writeLocalCustomTags(next);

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

  const db = getDb();
  let baseCustom = readLocalCustomTags();
  let baseExcluded = readLocalExcludedTags();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'location_tags'));
      const data = snap.data() as
        | { customTags?: string[]; excludedDefaultTags?: string[] }
        | undefined;
      if (Array.isArray(data?.customTags)) {
        baseCustom = normalizeLocations(data.customTags);
      }
      if (Array.isArray(data?.excludedDefaultTags)) {
        baseExcluded = normalizeLocations(data.excludedDefaultTags);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const nextCustom = baseCustom.filter((t) => t.toLowerCase() !== target);
  writeLocalCustomTags(nextCustom);

  const matchingDefault = DEFAULT_LOCATION_TAGS.find(
    (d) => d.trim().toLowerCase() === target
  );
  const nextExcluded = matchingDefault
    ? normalizeLocations([...baseExcluded, matchingDefault])
    : baseExcluded;
  writeLocalExcludedTags(nextExcluded);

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

export async function renameLocationTag(
  oldTag: string,
  newTag: string,
  teachersToUpdate?: TeacherRecord[]
): Promise<string> {
  const oldClean = oldTag.trim().replace(/\s+/g, ' ');
  const newClean = newTag.trim().replace(/\s+/g, ' ');
  if (!oldClean || !newClean) return oldClean || newClean;

  const oldLow = oldClean.toLowerCase();
  const newLow = newClean.toLowerCase();
  if (oldClean === newClean) return newClean;

  const db = getDb();
  let baseCustom = readLocalCustomTags();
  let baseExcluded = readLocalExcludedTags();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'location_tags'));
      const data = snap.data() as
        | { customTags?: string[]; excludedDefaultTags?: string[] }
        | undefined;
      if (Array.isArray(data?.customTags)) {
        baseCustom = normalizeLocations(data.customTags);
      }
      if (Array.isArray(data?.excludedDefaultTags)) {
        baseExcluded = normalizeLocations(data.excludedDefaultTags);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  // Remove nome antigo das tags personalizadas (ou substitui se não for padrão exato)
  let nextCustom = baseCustom.filter((t) => t.toLowerCase() !== oldLow);
  let nextExcluded = [...baseExcluded];

  const matchingOldDefault = DEFAULT_LOCATION_TAGS.find(
    (d) => d.trim().toLowerCase() === oldLow
  );
  if (matchingOldDefault && newClean !== matchingOldDefault) {
    nextExcluded = normalizeLocations([...nextExcluded, matchingOldDefault]);
  }

  const matchingNewDefault = DEFAULT_LOCATION_TAGS.find(
    (d) => d.trim() === newClean
  );
  if (matchingNewDefault) {
    nextExcluded = nextExcluded.filter(
      (t) => t.toLowerCase() !== matchingNewDefault.toLowerCase()
    );
  } else {
    const existingDefaultSameLower = DEFAULT_LOCATION_TAGS.find(
      (d) => d.trim().toLowerCase() === newLow
    );
    if (existingDefaultSameLower && existingDefaultSameLower !== newClean) {
      nextExcluded = normalizeLocations([...nextExcluded, existingDefaultSameLower]);
    }
    nextCustom = normalizeLocations([...nextCustom, newClean]);
  }

  writeLocalExcludedTags(nextExcluded);
  writeLocalCustomTags(nextCustom);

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

  const candidates =
    teachersToUpdate && teachersToUpdate.length > 0
      ? teachersToUpdate
      : readLocalTeachers();

  const affected = candidates.filter(
    (t) =>
      (t.locations ?? []).some((loc) => loc.trim().toLowerCase() === oldLow) ||
      Object.values(t.slotLocations ?? {}).some(
        (loc) => loc.trim().toLowerCase() === oldLow
      ) ||
      Object.values(t.originalSlotLocations ?? {}).some(
        (loc) => loc.trim().toLowerCase() === oldLow
      )
  );

  for (const t of affected) {
    const nextLocations = normalizeLocations(
      (t.locations ?? []).map((loc) =>
        loc.trim().toLowerCase() === oldLow ? newClean : loc
      )
    );
    const nextSlotLocs = normalizeSlotGroups(t.slotLocations);
    for (const [k, v] of Object.entries(nextSlotLocs)) {
      if (v.trim().toLowerCase() === oldLow) {
        nextSlotLocs[k] = newClean;
      }
    }
    const nextOriginalSlotLocs = normalizeSlotGroups(t.originalSlotLocations);
    for (const [k, v] of Object.entries(nextOriginalSlotLocs)) {
      if (v.trim().toLowerCase() === oldLow) {
        nextOriginalSlotLocs[k] = newClean;
      }
    }
    await saveTeacher(
      {
        ...t,
        locations: nextLocations,
        slotLocations: nextSlotLocs,
        slotGroups: normalizeSlotGroups(t.slotGroups),
        originalSegments: getOriginalSegments(t),
        originalAvailability: getOriginalAvailability(t),
        originalSlotGroups: t.originalSlotGroups ?? {},
        originalSlotLocations: nextOriginalSlotLocs,
      },
      { source: 'admin' }
    );
  }

  return newClean;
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
          const next = normalizeLocations(data.siglas);
          localStorage.setItem(LOCAL_GROUP_SIGLAS_KEY, JSON.stringify(next));
          onData(next);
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
          const next = normalizeLocations(data.enabledSiglas);
          localStorage.setItem(
            LOCAL_ENABLED_GROUP_SIGLAS_KEY,
            JSON.stringify(next)
          );
          onData(next);
        } else if (data && Array.isArray(data.siglas)) {
          const next = normalizeLocations(data.siglas);
          localStorage.setItem(
            LOCAL_ENABLED_GROUP_SIGLAS_KEY,
            JSON.stringify(next)
          );
          onData(next);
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
  if (!clean || isNoGroupTag(clean)) return readLocalGroupSiglas();

  const db = getDb();
  let current = readLocalGroupSiglas();
  let currentEnabled = readLocalEnabledGroupSiglas();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'group_siglas'));
      const data = snap.data() as
        | { siglas?: string[]; enabledSiglas?: string[] }
        | undefined;
      if (Array.isArray(data?.siglas)) {
        current = normalizeLocations(data.siglas);
      }
      if (Array.isArray(data?.enabledSiglas)) {
        currentEnabled = normalizeLocations(data.enabledSiglas);
      } else if (Array.isArray(data?.siglas)) {
        currentEnabled = normalizeLocations(data.siglas);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const next = normalizeLocations([...current, clean]);
  const nextEnabled = normalizeLocations([...currentEnabled, clean]);
  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }
  return next;
}

export async function removeGroupSigla(
  sigla: string,
  teachersToClean?: TeacherRecord[]
): Promise<string[]> {
  const clean = sigla.trim().replace(/\s+/g, ' ');
  const target = clean.toLowerCase();
  if (!target) return readLocalGroupSiglas();

  const db = getDb();
  let current = readLocalGroupSiglas();
  let currentEnabled = readLocalEnabledGroupSiglas();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'group_siglas'));
      const data = snap.data() as
        | { siglas?: string[]; enabledSiglas?: string[] }
        | undefined;
      if (Array.isArray(data?.siglas)) {
        current = normalizeLocations(data.siglas);
      }
      if (Array.isArray(data?.enabledSiglas)) {
        currentEnabled = normalizeLocations(data.enabledSiglas);
      } else if (Array.isArray(data?.siglas)) {
        currentEnabled = normalizeLocations(data.siglas);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const next = current.filter((s) => s.toLowerCase() !== target);
  const nextEnabled = currentEnabled.filter((s) => s.toLowerCase() !== target);
  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }

  if (teachersToClean && teachersToClean.length > 0) {
    const matchesTag = (val: string) =>
      val
        .split(',')
        .map((p) => p.trim().replace(/\s+/g, ' ').toLowerCase())
        .filter(Boolean)
        .some((p) => p === target);

    const affected = teachersToClean.filter(
      (t) =>
        (t.groups ?? []).some(matchesTag) ||
        Object.values(t.slotGroups ?? {}).some(matchesTag)
    );

    for (const t of affected) {
      const remainingGroups = normalizeLocations(
        (t.groups ?? []).filter((g) => g.trim().replace(/\s+/g, ' ').toLowerCase() !== target)
      );
      const nextSlotGroups = normalizeSlotGroups(t.slotGroups);
      for (const [k, v] of Object.entries(nextSlotGroups)) {
        const kept = v
          .split(',')
          .map((p) => p.trim().replace(/\s+/g, ' '))
          .filter((p) => p && p.toLowerCase() !== target);
        if (kept.length > 0) {
          nextSlotGroups[k] = kept.join(', ');
        } else {
          delete nextSlotGroups[k];
        }
      }
      await saveTeacher(
        {
          ...t,
          groups: remainingGroups,
          slotGroups: nextSlotGroups,
          slotLocations: normalizeSlotGroups(t.slotLocations),
          originalSegments: getOriginalSegments(t),
          originalAvailability: getOriginalAvailability(t),
          originalSlotGroups: t.originalSlotGroups ?? {},
          originalSlotLocations: t.originalSlotLocations ?? {},
        },
        { source: 'admin' }
      );
    }
  }

  return next;
}

export async function renameGroupSigla(
  oldSigla: string,
  newSigla: string,
  teachersToUpdate?: TeacherRecord[]
): Promise<string> {
  const oldClean = oldSigla.trim().replace(/\s+/g, ' ');
  const newClean = newSigla.trim().replace(/\s+/g, ' ');
  if (!oldClean || !newClean) return oldClean || newClean;

  const oldLow = oldClean.toLowerCase();
  if (oldClean === newClean) return newClean;

  const db = getDb();
  let current = readLocalGroupSiglas();
  let currentEnabled = readLocalEnabledGroupSiglas();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'group_siglas'));
      const data = snap.data() as
        | { siglas?: string[]; enabledSiglas?: string[] }
        | undefined;
      if (Array.isArray(data?.siglas)) {
        current = normalizeLocations(data.siglas);
      }
      if (Array.isArray(data?.enabledSiglas)) {
        currentEnabled = normalizeLocations(data.enabledSiglas);
      } else if (Array.isArray(data?.siglas)) {
        currentEnabled = normalizeLocations(data.siglas);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const wasPresent = current.some((s) => s.toLowerCase() === oldLow);
  const replacedList = wasPresent
    ? current.map((s) => (s.toLowerCase() === oldLow ? newClean : s))
    : [...current, newClean];
  const next = normalizeLocations(replacedList);

  const wasEnabled = currentEnabled.some((s) => s.toLowerCase() === oldLow);
  const replacedEnabled = wasEnabled
    ? currentEnabled.map((s) => (s.toLowerCase() === oldLow ? newClean : s))
    : [...currentEnabled, newClean];
  const nextEnabled = normalizeLocations(replacedEnabled);

  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }

  const candidates =
    teachersToUpdate && teachersToUpdate.length > 0
      ? teachersToUpdate
      : readLocalTeachers();

  const matchesTag = (val: string) =>
    val
      .split(',')
      .map((p) => p.trim().replace(/\s+/g, ' ').toLowerCase())
      .filter(Boolean)
      .some((p) => p === oldLow);

  const replaceTagInSlotVal = (val: string) =>
    val
      .split(',')
      .map((p) => p.trim().replace(/\s+/g, ' '))
      .filter(Boolean)
      .map((p) => (p.toLowerCase() === oldLow ? newClean : p))
      .join(', ');

  const affected = candidates.filter(
    (t) =>
      (t.groups ?? []).some(matchesTag) ||
      Object.values(t.slotGroups ?? {}).some(matchesTag) ||
      Object.values(t.originalSlotGroups ?? {}).some(matchesTag)
  );

  for (const t of affected) {
    const nextGroups = normalizeLocations(
      (t.groups ?? []).map((g) =>
        g.trim().replace(/\s+/g, ' ').toLowerCase() === oldLow ? newClean : g
      )
    );
    const nextSlotGroups = normalizeSlotGroups(t.slotGroups);
    for (const [k, v] of Object.entries(nextSlotGroups)) {
      if (matchesTag(v)) {
        nextSlotGroups[k] = replaceTagInSlotVal(v);
      }
    }
    const nextOriginalSlotGroups = normalizeSlotGroups(t.originalSlotGroups);
    for (const [k, v] of Object.entries(nextOriginalSlotGroups)) {
      if (matchesTag(v)) {
        nextOriginalSlotGroups[k] = replaceTagInSlotVal(v);
      }
    }
    await saveTeacher(
      {
        ...t,
        groups: nextGroups,
        slotGroups: nextSlotGroups,
        slotLocations: normalizeSlotGroups(t.slotLocations),
        originalSegments: getOriginalSegments(t),
        originalAvailability: getOriginalAvailability(t),
        originalSlotGroups: nextOriginalSlotGroups,
        originalSlotLocations: normalizeSlotGroups(t.originalSlotLocations),
      },
      { source: 'admin' }
    );
  }

  return newClean;
}

async function transformGroupCatalogAndTeachers(
  transformSingleTag: (tag: string) => string | null,
  teachersToUpdate?: TeacherRecord[]
): Promise<string[]> {
  const db = getDb();
  let current = readLocalGroupSiglas();
  let currentEnabled = readLocalEnabledGroupSiglas();
  if (db) {
    try {
      const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'group_siglas'));
      const data = snap.data() as
        | { siglas?: string[]; enabledSiglas?: string[] }
        | undefined;
      if (Array.isArray(data?.siglas)) {
        current = normalizeLocations(data.siglas);
      }
      if (Array.isArray(data?.enabledSiglas)) {
        currentEnabled = normalizeLocations(data.enabledSiglas);
      } else if (Array.isArray(data?.siglas)) {
        currentEnabled = normalizeLocations(data.siglas);
      }
    } catch {
      // fallback to local snapshot
    }
  }

  const transformList = (list: string[]) =>
    normalizeLocations(
      list
        .map((item) => transformSingleTag(item))
        .filter((item): item is string => Boolean(item && item.trim()))
    );

  const next = transformList(current);
  const nextEnabled = transformList(currentEnabled);
  writeLocalGroupSiglas(next);
  writeLocalEnabledGroupSiglas(nextEnabled);

  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'group_siglas'),
      { siglas: next, enabledSiglas: nextEnabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  }

  const candidates =
    teachersToUpdate && teachersToUpdate.length > 0
      ? teachersToUpdate
      : readLocalTeachers();

  const transformSlotValue = (rawVal: string): { changed: boolean; nextVal: string } => {
    const tags = splitGroupTags(rawVal);
    if (tags.length === 0) return { changed: false, nextVal: '' };
    const mapped = tags
      .map((tag) => transformSingleTag(tag))
      .filter((item): item is string => Boolean(item && item.trim()));
    const deduped = normalizeLocations(mapped);
    const nextVal = deduped.join(', ');
    return {
      changed: nextVal !== tags.join(', '),
      nextVal,
    };
  };

  for (const t of candidates) {
    const prevGroups = normalizeLocations(t.groups ?? []);
    const nextGroups = transformList(prevGroups);
    const groupsChanged =
      prevGroups.length !== nextGroups.length ||
      prevGroups.some((g, idx) => g !== nextGroups[idx]);

    let slotGroupsChanged = false;
    const nextSlotGroups = normalizeSlotGroups(t.slotGroups);
    for (const [k, v] of Object.entries(nextSlotGroups)) {
      const res = transformSlotValue(v);
      if (res.changed) {
        slotGroupsChanged = true;
        if (res.nextVal) {
          nextSlotGroups[k] = res.nextVal;
        } else {
          delete nextSlotGroups[k];
        }
      }
    }

    let origSlotGroupsChanged = false;
    const nextOrigSlotGroups = normalizeSlotGroups(t.originalSlotGroups);
    for (const [k, v] of Object.entries(nextOrigSlotGroups)) {
      const res = transformSlotValue(v);
      if (res.changed) {
        origSlotGroupsChanged = true;
        if (res.nextVal) {
          nextOrigSlotGroups[k] = res.nextVal;
        } else {
          delete nextOrigSlotGroups[k];
        }
      }
    }

    if (!groupsChanged && !slotGroupsChanged && !origSlotGroupsChanged) continue;

    await saveTeacher(
      {
        ...t,
        groups: nextGroups,
        slotGroups: nextSlotGroups,
        slotLocations: normalizeSlotGroups(t.slotLocations),
        originalSegments: getOriginalSegments(t),
        originalAvailability: getOriginalAvailability(t),
        originalSlotGroups: nextOrigSlotGroups,
        originalSlotLocations: normalizeSlotGroups(t.originalSlotLocations),
      },
      { source: 'admin' }
    );
  }

  return next;
}

export async function renameAgrupada(
  oldAgrupada: string,
  newAgrupada: string,
  teachersToUpdate?: TeacherRecord[]
): Promise<string> {
  const oldClean = oldAgrupada.trim().replace(/\s+/g, ' ');
  const newClean = newAgrupada.trim().replace(/\s+/g, ' ');
  if (!oldClean || !newClean || oldClean === newClean) return oldClean || newClean;
  await transformGroupCatalogAndTeachers(
    (tag) => replaceAgrupadaInTag(tag, oldClean, newClean),
    teachersToUpdate
  );
  return newClean;
}

export async function removeAgrupada(
  agrupada: string,
  teachersToClean?: TeacherRecord[]
): Promise<string[]> {
  const target = agrupada.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!target) return readLocalGroupSiglas();
  return transformGroupCatalogAndTeachers((tag) => {
    const parsed = parseGroupTagParts(tag);
    return parsed.agrupada.toLowerCase() === target ? null : tag;
  }, teachersToClean);
}

export async function renameGrupo(
  oldGrupo: string,
  newGrupo: string,
  teachersToUpdate?: TeacherRecord[]
): Promise<string> {
  const oldClean = oldGrupo.trim().replace(/\s+/g, ' ');
  const newClean = newGrupo.trim().replace(/\s+/g, ' ');
  if (!oldClean || !newClean || oldClean === newClean) return oldClean || newClean;
  await transformGroupCatalogAndTeachers(
    (tag) => replaceGrupoInTag(tag, oldClean, newClean),
    teachersToUpdate
  );
  return newClean;
}

export async function removeGrupo(
  grupo: string,
  teachersToClean?: TeacherRecord[]
): Promise<string[]> {
  const target = grupo.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!target) return readLocalGroupSiglas();
  return transformGroupCatalogAndTeachers((tag) => {
    const parsed = parseGroupTagParts(tag);
    return parsed.grupo.toLowerCase() === target ? null : tag;
  }, teachersToClean);
}

export async function clearAllTeacherGroups(
  teachersToClean?: TeacherRecord[]
): Promise<number> {
  const candidates =
    teachersToClean && teachersToClean.length > 0
      ? teachersToClean
      : readLocalTeachers();

  const affected = candidates.filter(
    (t) =>
      normalizeLocations(t.groups ?? []).length > 0 ||
      Object.keys(normalizeSlotGroups(t.slotGroups)).length > 0
  );

  for (const t of affected) {
    await saveTeacher(
      {
        ...t,
        groups: [],
        slotGroups: {},
        slotLocations: normalizeSlotGroups(t.slotLocations),
        originalSegments: getOriginalSegments(t),
        originalAvailability: getOriginalAvailability(t),
        originalSlotGroups: t.originalSlotGroups ?? {},
        originalSlotLocations: normalizeSlotGroups(t.originalSlotLocations),
      },
      { source: 'admin' }
    );
  }

  return affected.length;
}

export interface CloudAdminPreferences {
  activeTab?: 'consolidated' | 'byTeacher' | 'byLocation' | 'teachers' | 'exports';
  selectedViewTeacherId?: string;
  matrixSegment?: SegmentKey;
  restrictDragToOriginal?: boolean;
  cellLabelMode?: 'teacher' | 'subject';
  cellColorMode?: 'subject' | 'location';
  showFreeSpaces?: boolean;
  showWithoutGroup?: boolean;
  showWithoutRoom?: boolean;
  updatedAt?: string;
}

export function readLocalAdminPreferences(): CloudAdminPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_ADMIN_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function subscribeAdminPreferences(
  onData: (prefs: CloudAdminPreferences) => void
): () => void {
  const db = getDb();
  if (!db) return () => {};

  const ref = doc(db, SETTINGS_COLLECTION, 'admin_preferences');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as CloudAdminPreferences | undefined;
      if (!data) return;
      try {
        const merged = { ...readLocalAdminPreferences(), ...data };
        localStorage.setItem(LOCAL_ADMIN_PREFS_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage quota errors
      }
      onData(data);
    },
    (err) => {
      console.error('Erro ao sincronizar preferências na nuvem:', err);
    }
  );
}

export async function saveAdminPreferences(
  prefs: CloudAdminPreferences
): Promise<void> {
  const payload = stripUndefinedDeep({
    ...prefs,
    updatedAt: new Date().toISOString(),
  });
  try {
    localStorage.setItem(LOCAL_ADMIN_PREFS_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
  const db = getDb();
  if (db) {
    await setDoc(doc(db, SETTINGS_COLLECTION, 'admin_preferences'), payload, {
      merge: true,
    });
  }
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

const PATIO_LOCAL_EVENT = 'gradedocente:patio-schedules-updated';

function normalizePatioEntriesList(raw: unknown): PatioScheduleEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is PatioScheduleEntry => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.agrupada === 'string' &&
        typeof obj.day === 'string' &&
        typeof obj.startMinutes === 'number' &&
        typeof obj.endMinutes === 'number' &&
        typeof obj.location === 'string'
      );
    })
    .map((e) => ({
      ...e,
      agrupada: e.agrupada.trim().replace(/\s+/g, ' '),
      location: e.location.trim().replace(/\s+/g, ' '),
    }));
}

export function readLocalPatioSchedules(): PatioScheduleEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_PATIO_SCHEDULES_KEY);
    if (!raw) return [];
    return normalizePatioEntriesList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalPatioSchedules(entries: PatioScheduleEntry[]): void {
  try {
    localStorage.setItem(LOCAL_PATIO_SCHEDULES_KEY, JSON.stringify(entries));
    window.dispatchEvent(new CustomEvent(PATIO_LOCAL_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribePatioSchedules(
  onData: (entries: PatioScheduleEntry[]) => void
): () => void {
  onData(readLocalPatioSchedules());

  const handleLocalChange = () => {
    onData(readLocalPatioSchedules());
  };
  window.addEventListener(PATIO_LOCAL_EVENT, handleLocalChange);

  const db = getDb();
  if (!db) {
    return () => {
      window.removeEventListener(PATIO_LOCAL_EVENT, handleLocalChange);
    };
  }

  const ref = doc(db, SETTINGS_COLLECTION, 'patio_schedules');
  const unsub = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { entries?: unknown } | undefined;
      const entries = normalizePatioEntriesList(data?.entries ?? []);
      writeLocalPatioSchedules(entries);
      onData(entries);
    },
    (err) => {
      console.error('Erro ao sincronizar horários de pátio na nuvem:', err);
    }
  );

  return () => {
    window.removeEventListener(PATIO_LOCAL_EVENT, handleLocalChange);
    unsub();
  };
}

export async function saveAllPatioSchedules(
  entries: PatioScheduleEntry[]
): Promise<void> {
  const clean = normalizePatioEntriesList(entries);
  writeLocalPatioSchedules(clean);
  const db = getDb();
  if (db) {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, 'patio_schedules'),
      stripUndefinedDeep({
        entries: clean,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  }
}

export async function upsertPatioScheduleEntries(
  items: Array<
    Omit<PatioScheduleEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  >,
  currentEntries?: PatioScheduleEntry[]
): Promise<PatioScheduleEntry[]> {
  const now = new Date().toISOString();
  const base = [...(currentEntries ?? readLocalPatioSchedules())];

  for (const item of items) {
    const cleanAg = item.agrupada.trim().replace(/\s+/g, ' ');
    const cleanLoc = item.location.trim().replace(/\s+/g, ' ');
    if (!cleanAg || !cleanLoc) continue;
    if (item.id) {
      const idx = base.findIndex((e) => e.id === item.id);
      if (idx >= 0) {
        base[idx] = {
          ...base[idx],
          ...item,
          id: item.id,
          agrupada: cleanAg,
          location: cleanLoc,
          updatedAt: now,
        };
        continue;
      }
    }
    const newId =
      item.id ??
      `patio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    base.push({
      ...item,
      id: newId,
      agrupada: cleanAg,
      location: cleanLoc,
      createdAt: now,
      updatedAt: now,
    });
  }

  await saveAllPatioSchedules(base);
  return base;
}

export async function deletePatioScheduleEntry(
  id: string,
  currentEntries?: PatioScheduleEntry[]
): Promise<PatioScheduleEntry[]> {
  const base = currentEntries ?? readLocalPatioSchedules();
  const next = base.filter((e) => e.id !== id);
  await saveAllPatioSchedules(next);
  return next;
}
