import * as SQLite from 'expo-sqlite';
import type {
  CalendarEventItem,
  ChapterItem,
  CourseItem,
  MaterialItem,
  NotificationItem,
  StudentProfile,
  TimetableSlotItem,
} from './types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('nelearn_offline.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS local_profile (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          student_id TEXT NOT NULL,
          full_name TEXT NOT NULL,
          department_id INTEGER NOT NULL,
          department_code TEXT NOT NULL,
          department_name_en TEXT NOT NULL,
          department_name_ar TEXT,
          semester INTEGER NOT NULL,
          google_email TEXT,
          status TEXT NOT NULL,
          is_admin INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS local_courses (
          id INTEGER PRIMARY KEY,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          name_ar TEXT,
          description TEXT,
          credit_hours INTEGER,
          doctors_label TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS local_chapters (
          id INTEGER PRIMARY KEY,
          course_id INTEGER NOT NULL,
          chapter_number INTEGER,
          order_index INTEGER NOT NULL DEFAULT 0,
          title TEXT NOT NULL,
          published_at TEXT
        );

        CREATE TABLE IF NOT EXISTS local_materials (
          id INTEGER PRIMARY KEY,
          chapter_id INTEGER NOT NULL,
          course_id INTEGER NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          r2_key TEXT,
          url TEXT,
          original_filename TEXT,
          size_bytes INTEGER,
          duration_sec INTEGER,
          page_count INTEGER,
          version INTEGER NOT NULL DEFAULT 1,
          order_index INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS local_downloads (
          material_id INTEGER PRIMARY KEY,
          local_uri TEXT NOT NULL,
          downloaded_version INTEGER NOT NULL,
          size_bytes INTEGER NOT NULL DEFAULT 0,
          downloaded_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS local_progress (
          material_id INTEGER PRIMARY KEY,
          position INTEGER NOT NULL DEFAULT 0,
          percent REAL NOT NULL DEFAULT 0,
          completed INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL,
          dirty INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS local_notifications (
          id INTEGER PRIMARY KEY,
          course_id INTEGER,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT,
          ref_id INTEGER,
          created_at TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS local_timetable_slots (
          id INTEGER PRIMARY KEY,
          department_id INTEGER NOT NULL,
          semester INTEGER NOT NULL,
          course_id INTEGER,
          session_type TEXT NOT NULL,
          title TEXT NOT NULL,
          title_ar TEXT,
          instructor TEXT,
          instructor_ar TEXT,
          day_of_week INTEGER NOT NULL,
          start_time TEXT NOT NULL,
          end_time TEXT NOT NULL,
          room TEXT
        );

        CREATE TABLE IF NOT EXISTS local_calendar_events (
          id INTEGER PRIMARY KEY,
          academic_year TEXT NOT NULL,
          department_id INTEGER,
          event_type TEXT NOT NULL,
          title TEXT NOT NULL,
          title_ar TEXT,
          notes TEXT,
          notes_ar TEXT,
          event_date TEXT NOT NULL,
          end_date TEXT,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    [key],
  );
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export async function saveLocalProfile(profile: StudentProfile): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO local_profile (id, student_id, full_name, department_id, department_code, department_name_en, department_name_ar, semester, google_email, status, is_admin)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       student_id = excluded.student_id,
       full_name = excluded.full_name,
       department_id = excluded.department_id,
       department_code = excluded.department_code,
       department_name_en = excluded.department_name_en,
       department_name_ar = excluded.department_name_ar,
       semester = excluded.semester,
       google_email = excluded.google_email,
       status = excluded.status,
       is_admin = excluded.is_admin`,
    [
      profile.student_id,
      profile.full_name,
      profile.department_id,
      profile.department_code,
      profile.department_name_en,
      profile.department_name_ar,
      profile.semester,
      profile.google_email,
      profile.status,
      profile.is_admin ? 1 : 0,
    ],
  );
}

export async function getLocalProfile(): Promise<StudentProfile | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<any>('SELECT * FROM local_profile WHERE id = 1');
  if (!row) return null;
  return { ...row, is_admin: row.is_admin === 1 };
}

export async function replaceCatalog(params: {
  courses: Array<{
    id: number;
    code: string;
    name: string;
    name_ar: string | null;
    description: string | null;
    credit_hours: number | null;
    doctors_label: string;
  }>;
  chapters: ChapterItem[];
  materials: Array<{
    id: number;
    chapter_id: number;
    course_id: number;
    type: string;
    title: string;
    r2_key: string | null;
    url: string | null;
    original_filename: string | null;
    size_bytes: number | null;
    duration_sec: number | null;
    page_count: number | null;
    version: number;
    order_index: number;
  }>;
}): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM local_courses; DELETE FROM local_chapters; DELETE FROM local_materials;');
    for (const c of params.courses) {
      await db.runAsync(
        'INSERT INTO local_courses (id, code, name, name_ar, description, credit_hours, doctors_label) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [c.id, c.code, c.name, c.name_ar, c.description, c.credit_hours, c.doctors_label],
      );
    }
    for (const ch of params.chapters) {
      await db.runAsync(
        'INSERT INTO local_chapters (id, course_id, chapter_number, order_index, title, published_at) VALUES (?, ?, ?, ?, ?, ?)',
        [ch.id, ch.course_id, ch.chapter_number, ch.order_index, ch.title, ch.published_at],
      );
    }
    for (const m of params.materials) {
      await db.runAsync(
        `INSERT INTO local_materials (id, chapter_id, course_id, type, title, r2_key, url, original_filename, size_bytes, duration_sec, page_count, version, order_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.chapter_id,
          m.course_id,
          m.type,
          m.title,
          m.r2_key,
          m.url,
          m.original_filename,
          m.size_bytes,
          m.duration_sec,
          m.page_count,
          m.version,
          m.order_index,
        ],
      );
    }
  });
}

export async function getLocalCourses(): Promise<CourseItem[]> {
  const db = await getDb();
  return db.getAllAsync<CourseItem>(`
    SELECT
      c.id,
      c.code,
      c.name,
      c.name_ar,
      c.description,
      c.credit_hours,
      c.doctors_label,
      (SELECT COUNT(*) FROM local_chapters ch WHERE ch.course_id = c.id) AS chapters_count,
      (SELECT COUNT(*) FROM local_materials m WHERE m.course_id = c.id AND m.r2_key IS NOT NULL) AS materials_count,
      (SELECT COUNT(*) FROM local_materials m
         JOIN local_downloads d ON d.material_id = m.id
         WHERE m.course_id = c.id) AS downloaded_count,
      (SELECT COUNT(*) FROM local_materials m
         JOIN local_progress p ON p.material_id = m.id
         WHERE m.course_id = c.id AND p.completed = 1) AS completed_count,
      (SELECT COUNT(*) FROM local_materials m
         JOIN local_downloads d ON d.material_id = m.id
         WHERE m.course_id = c.id AND d.downloaded_version < m.version) AS updates_count,
      COALESCE((SELECT SUM(d.size_bytes) FROM local_materials m
         JOIN local_downloads d ON d.material_id = m.id
         WHERE m.course_id = c.id), 0) AS downloaded_bytes
    FROM local_courses c
    ORDER BY c.code ASC
  `);
}

export async function getLocalCourseById(courseId: number): Promise<CourseItem | null> {
  const courses = await getLocalCourses();
  return courses.find((c) => c.id === courseId) ?? null;
}

export async function getLocalChapters(courseId: number): Promise<ChapterItem[]> {
  const db = await getDb();
  return db.getAllAsync<ChapterItem>(
    'SELECT * FROM local_chapters WHERE course_id = ? ORDER BY order_index ASC, chapter_number ASC, id ASC',
    [courseId],
  );
}

export async function getLocalMaterialsForCourse(courseId: number): Promise<MaterialItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    `SELECT
       m.*,
       d.local_uri,
       d.downloaded_version,
       COALESCE(p.position, 0) AS progress_position,
       COALESCE(p.percent, 0) AS progress_percent,
       COALESCE(p.completed, 0) AS completed
     FROM local_materials m
     LEFT JOIN local_chapters c ON c.id = m.chapter_id
     LEFT JOIN local_downloads d ON d.material_id = m.id
     LEFT JOIN local_progress p ON p.material_id = m.id
     WHERE m.course_id = ?
     ORDER BY c.order_index ASC, c.chapter_number ASC, c.id ASC, m.order_index ASC, m.id ASC`,
    [courseId],
  );
  return rows.map((r) => ({ ...r, completed: r.completed === 1 }));
}

export async function getLocalMaterialById(materialId: number): Promise<MaterialItem | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<any>(
    `SELECT
       m.*,
       d.local_uri,
       d.downloaded_version,
       COALESCE(p.position, 0) AS progress_position,
       COALESCE(p.percent, 0) AS progress_percent,
       COALESCE(p.completed, 0) AS completed
     FROM local_materials m
     LEFT JOIN local_downloads d ON d.material_id = m.id
     LEFT JOIN local_progress p ON p.material_id = m.id
     WHERE m.id = ?`,
    [materialId],
  );
  if (!row) return null;
  return { ...row, completed: row.completed === 1 };
}

export async function upsertDownload(
  materialId: number,
  localUri: string,
  version: number,
  sizeBytes: number,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO local_downloads (material_id, local_uri, downloaded_version, size_bytes, downloaded_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(material_id) DO UPDATE SET
       local_uri = excluded.local_uri,
       downloaded_version = excluded.downloaded_version,
       size_bytes = excluded.size_bytes,
       downloaded_at = excluded.downloaded_at`,
    [materialId, localUri, version, sizeBytes, new Date().toISOString()],
  );
}

export async function removeDownloadRecord(materialId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM local_downloads WHERE material_id = ?', [materialId]);
}

export async function getAllDownloads(): Promise<
  Array<{ material_id: number; local_uri: string; size_bytes: number }>
> {
  const db = await getDb();
  return db.getAllAsync('SELECT material_id, local_uri, size_bytes FROM local_downloads');
}

export async function getCourseDownloads(
  courseId: number,
): Promise<Array<{ material_id: number; local_uri: string }>> {
  const db = await getDb();
  return db.getAllAsync(
    `SELECT d.material_id, d.local_uri
     FROM local_downloads d
     JOIN local_materials m ON m.id = d.material_id
     WHERE m.course_id = ?`,
    [courseId],
  );
}

export async function saveLocalProgress(
  materialId: number,
  position: number,
  percent: number,
  completed: boolean,
  dirty = true,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO local_progress (material_id, position, percent, completed, updated_at, dirty)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(material_id) DO UPDATE SET
       position = excluded.position,
       percent = excluded.percent,
       completed = excluded.completed,
       updated_at = excluded.updated_at,
       dirty = excluded.dirty`,
    [materialId, Math.floor(position), Math.min(100, Math.max(0, percent)), completed ? 1 : 0, new Date().toISOString(), dirty ? 1 : 0],
  );
}

export async function getDirtyProgress(): Promise<
  Array<{ material_id: number; position: number; percent: number; completed: number; updated_at: string }>
> {
  const db = await getDb();
  return db.getAllAsync('SELECT * FROM local_progress WHERE dirty = 1');
}

export async function markProgressClean(materialIds: number[]): Promise<void> {
  if (materialIds.length === 0) return;
  const db = await getDb();
  const placeholders = materialIds.map(() => '?').join(',');
  await db.runAsync(`UPDATE local_progress SET dirty = 0 WHERE material_id IN (${placeholders})`, materialIds);
}

export async function replaceLocalNotifications(items: NotificationItem[]): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM local_notifications;');
    for (const n of items) {
      await db.runAsync(
        `INSERT INTO local_notifications (id, course_id, type, title, body, ref_id, created_at, is_read)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [n.id, n.course_id, n.type, n.title, n.body, n.ref_id, n.created_at, n.is_read ? 1 : 0],
      );
    }
  });
}

export async function getLocalNotifications(): Promise<NotificationItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM local_notifications ORDER BY created_at DESC LIMIT 100',
  );
  return rows.map((r) => ({ ...r, is_read: r.is_read === 1 }));
}

export async function markLocalNotificationRead(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE local_notifications SET is_read = 1 WHERE id = ?', [id]);
}

export async function getUnreadNotificationCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM local_notifications WHERE is_read = 0',
  );
  return row?.cnt ?? 0;
}

export async function searchOfflineMaterials(query: string): Promise<
  Array<MaterialItem & { course_code: string; course_name_ar: string | null; course_name: string }>
> {
  const q = `%${query.trim()}%`;
  if (!query.trim()) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    `SELECT
       m.*,
       c.code AS course_code,
       c.name AS course_name,
       c.name_ar AS course_name_ar,
       d.local_uri,
       d.downloaded_version,
       COALESCE(p.position, 0) AS progress_position,
       COALESCE(p.percent, 0) AS progress_percent,
       COALESCE(p.completed, 0) AS completed
     FROM local_materials m
     JOIN local_courses c ON c.id = m.course_id
     LEFT JOIN local_chapters ch ON ch.id = m.chapter_id
     LEFT JOIN local_downloads d ON d.material_id = m.id
     LEFT JOIN local_progress p ON p.material_id = m.id
     WHERE m.title LIKE ? OR m.original_filename LIKE ? OR ch.title LIKE ? OR c.name LIKE ? OR c.name_ar LIKE ? OR c.code LIKE ?
     ORDER BY c.code ASC, m.order_index ASC
     LIMIT 30`,
    [q, q, q, q, q, q],
  );
  return rows.map((r) => ({ ...r, completed: r.completed === 1 }));
}

let scheduleTablesReady = false;

async function ensureScheduleTables(db: SQLite.SQLiteDatabase): Promise<void> {
  if (scheduleTablesReady) return;
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_timetable_slots (
      id INTEGER PRIMARY KEY,
      department_id INTEGER NOT NULL,
      semester INTEGER NOT NULL,
      course_id INTEGER,
      session_type TEXT NOT NULL,
      title TEXT NOT NULL,
      title_ar TEXT,
      instructor TEXT,
      instructor_ar TEXT,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room TEXT
    );

    CREATE TABLE IF NOT EXISTS local_calendar_events (
      id INTEGER PRIMARY KEY,
      academic_year TEXT NOT NULL,
      department_id INTEGER,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      title_ar TEXT,
      notes TEXT,
      notes_ar TEXT,
      event_date TEXT NOT NULL,
      end_date TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0
    );
  `);
  scheduleTablesReady = true;
}

export async function replaceLocalSchedule(params: {
  slots: TimetableSlotItem[];
  events: CalendarEventItem[];
}): Promise<void> {
  const db = await getDb();
  await ensureScheduleTables(db);
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM local_timetable_slots; DELETE FROM local_calendar_events;');
    for (const s of params.slots) {
      await db.runAsync(
        `INSERT INTO local_timetable_slots
           (id, department_id, semester, course_id, session_type, title, title_ar, instructor, instructor_ar, day_of_week, start_time, end_time, room)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          s.department_id,
          s.semester,
          s.course_id,
          s.session_type,
          s.title,
          s.title_ar,
          s.instructor,
          s.instructor_ar,
          s.day_of_week,
          s.start_time,
          s.end_time,
          s.room,
        ],
      );
    }
    for (const e of params.events) {
      await db.runAsync(
        `INSERT INTO local_calendar_events
           (id, academic_year, department_id, event_type, title, title_ar, notes, notes_ar, event_date, end_date, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          e.id,
          e.academic_year,
          e.department_id,
          e.event_type,
          e.title,
          e.title_ar,
          e.notes,
          e.notes_ar,
          e.event_date,
          e.end_date,
          e.sort_order,
        ],
      );
    }
  });
}

export async function getLocalTimetableSlots(): Promise<TimetableSlotItem[]> {
  const db = await getDb();
  await ensureScheduleTables(db);
  return db.getAllAsync<TimetableSlotItem>(
    'SELECT * FROM local_timetable_slots ORDER BY day_of_week ASC, start_time ASC, id ASC',
  );
}

export async function getLocalCalendarEvents(): Promise<CalendarEventItem[]> {
  const db = await getDb();
  await ensureScheduleTables(db);
  return db.getAllAsync<CalendarEventItem>(
    'SELECT * FROM local_calendar_events ORDER BY event_date ASC, sort_order ASC, id ASC',
  );
}

export async function clearAllUserData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    DELETE FROM local_profile;
    DELETE FROM local_courses;
    DELETE FROM local_chapters;
    DELETE FROM local_materials;
    DELETE FROM local_progress;
    DELETE FROM local_notifications;
    DELETE FROM local_timetable_slots;
    DELETE FROM local_calendar_events;
  `);
}
