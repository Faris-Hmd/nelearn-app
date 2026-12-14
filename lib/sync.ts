import Constants from 'expo-constants';
import { supabase } from './supabase';
import {
  getDirtyProgress,
  markProgressClean,
  replaceCatalog,
  replaceLocalNotifications,
  replaceLocalSchedule,
  saveLocalProfile,
  saveLocalProgress,
} from './db';
import type {
  AppRelease,
  CalendarEventItem,
  NotificationItem,
  StudentProfile,
  TimetableSlotItem,
} from './types';

export async function syncAllFromServer(): Promise<{
  profile: StudentProfile | null;
  latestRelease: AppRelease | null;
}> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { profile: null, latestRelease: null };

  // 1. Load student profile (or fall back to admin preview profile so admin can test the app!)
  let profile: StudentProfile | null = null;

  const { data: studentRow } = await supabase
    .from('students')
    .select(`
      student_id,
      full_name,
      department_id,
      semester,
      google_email,
      status,
      departments ( code, name_en, name_ar )
    `)
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (studentRow) {
    const dept = Array.isArray(studentRow.departments)
      ? studentRow.departments[0]
      : studentRow.departments;
    profile = {
      student_id: studentRow.student_id,
      full_name: studentRow.full_name,
      department_id: studentRow.department_id,
      department_code: dept?.code ?? '',
      department_name_en: dept?.name_en ?? '',
      department_name_ar: dept?.name_ar ?? null,
      semester: studentRow.semester,
      google_email: studentRow.google_email,
      status: studentRow.status,
      is_admin: false,
    };
  } else {
    const { data: adminRow } = await supabase
      .from('admins')
      .select('full_name, role')
      .eq('auth_user_id', user.id)
      .maybeSingle();
    if (adminRow) {
      profile = {
        student_id: user.email ?? 'ADMIN',
        full_name: `${adminRow.full_name} (Admin)`,
        department_id: 0,
        department_code: 'ALL',
        department_name_en: 'All Departments (Admin Preview)',
        department_name_ar: 'جميع الأقسام (معاينة الإدارة)',
        semester: 0,
        google_email: null,
        status: 'active',
        is_admin: true,
      };
    }
  }

  if (profile) {
    await saveLocalProfile(profile);
  }

  // 2. Push any dirty offline progress up to Supabase (students only)
  if (profile && !profile.is_admin) {
    const dirty = await getDirtyProgress();
    if (dirty.length > 0) {
      const payload = dirty.map((d) => ({
        student_id: profile!.student_id,
        material_id: d.material_id,
        position: d.position,
        percent: d.percent,
        completed: d.completed === 1,
        updated_at: d.updated_at,
      }));
      const { error: upErr } = await supabase
        .from('progress')
        .upsert(payload, { onConflict: 'student_id,material_id' });
      if (!upErr) {
        await markProgressClean(dirty.map((d) => d.material_id));
      }
    }
  }

  // 3. Pull courses, doctors, chapters, materials (RLS automatically scopes to student's dept+semester!)
  const { data: coursesData } = await supabase
    .from('courses')
    .select(`
      id,
      code,
      name,
      name_ar,
      description,
      credit_hours,
      course_doctors ( doctors ( full_name, title ) )
    `)
    .order('code', { ascending: true });

  const courses = (coursesData ?? []).map((c: any) => {
    const docNames = (c.course_doctors ?? [])
      .map((cd: any) => {
        const d = Array.isArray(cd.doctors) ? cd.doctors[0] : cd.doctors;
        if (!d) return null;
        return d.title ? `${d.title} ${d.full_name}` : d.full_name;
      })
      .filter(Boolean);
    return {
      id: c.id as number,
      code: c.code as string,
      name: c.name as string,
      name_ar: (c.name_ar ?? null) as string | null,
      description: (c.description ?? null) as string | null,
      credit_hours: (c.credit_hours ?? null) as number | null,
      doctors_label: docNames.join(' · '),
    };
  });

  const { data: chaptersData } = await supabase
    .from('chapters')
    .select('id, course_id, chapter_number, order_index, title, published_at')
    .order('order_index', { ascending: true });

  const chapters = (chaptersData ?? []).map((ch: any) => ({
    id: ch.id as number,
    course_id: ch.course_id as number,
    chapter_number: (ch.chapter_number ?? null) as number | null,
    order_index: (ch.order_index ?? 0) as number,
    title: ch.title as string,
    published_at: (ch.published_at ?? null) as string | null,
  }));

  const chapterCourseMap = new Map<number, number>();
  for (const ch of chapters) chapterCourseMap.set(ch.id, ch.course_id);

  const { data: materialsData } = await supabase
    .from('materials')
    .select('id, chapter_id, type, title, r2_key, url, original_filename, size_bytes, duration_sec, page_count, version, order_index')
    .order('order_index', { ascending: true });

  const materials = (materialsData ?? [])
    .filter((m: any) => chapterCourseMap.has(m.chapter_id))
    .map((m: any) => ({
      id: m.id as number,
      chapter_id: m.chapter_id as number,
      course_id: chapterCourseMap.get(m.chapter_id)!,
      type: m.type as string,
      title: m.title as string,
      r2_key: (m.r2_key ?? null) as string | null,
      url: (m.url ?? null) as string | null,
      original_filename: (m.original_filename ?? null) as string | null,
      size_bytes: (m.size_bytes ?? null) as number | null,
      duration_sec: (m.duration_sec ?? null) as number | null,
      page_count: (m.page_count ?? null) as number | null,
      version: (m.version ?? 1) as number,
      order_index: (m.order_index ?? 0) as number,
    }));

  await replaceCatalog({ courses, chapters, materials });

  // 4. Pull remote progress (merge into local SQLite cleanly)
  if (profile && !profile.is_admin) {
    const { data: remoteProgress } = await supabase
      .from('progress')
      .select('material_id, position, percent, completed');
    for (const p of remoteProgress ?? []) {
      await saveLocalProgress(p.material_id, p.position, p.percent, p.completed, false);
    }
  }

  // 5. Pull notifications + read states
  const { data: notifs } = await supabase
    .from('notifications')
    .select('id, course_id, type, title, body, ref_id, created_at')
    .order('created_at', { ascending: false })
    .limit(50);

  const { data: reads } = await supabase
    .from('notification_reads')
    .select('notification_id');
  const readSet = new Set((reads ?? []).map((r: any) => r.notification_id));

  const notifItems: NotificationItem[] = (notifs ?? []).map((n: any) => ({
    id: n.id,
    course_id: n.course_id,
    type: n.type,
    title: n.title,
    body: n.body,
    ref_id: n.ref_id,
    created_at: n.created_at,
    is_read: readSet.has(n.id),
  }));
  await replaceLocalNotifications(notifItems);

  // 5b. Pull timetable slots & academic calendar events (RLS scopes to student's dept/semester)
  const [{ data: slotsData, error: slotsErr }, { data: eventsData, error: eventsErr }] =
    await Promise.all([
      supabase
        .from('timetable_slots')
        .select('id, department_id, semester, course_id, session_type, title, title_ar, instructor, instructor_ar, day_of_week, start_time, end_time, room')
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('academic_calendar_events')
        .select('id, academic_year, department_id, event_type, title, title_ar, notes, notes_ar, event_date, end_date, sort_order')
        .order('event_date', { ascending: true })
        .order('sort_order', { ascending: true }),
    ]);

  if (!slotsErr && !eventsErr && slotsData && eventsData) {
    await replaceLocalSchedule({
      slots: slotsData as TimetableSlotItem[],
      events: eventsData as CalendarEventItem[],
    });
  }

  // 6. Check latest APK release
  let latestRelease: AppRelease | null = null;
  const { data: rel } = await supabase
    .from('app_releases')
    .select('version_code, version_name, apk_url, notes_ar, force_update')
    .order('version_code', { ascending: false })
    .limit(1)
    .maybeSingle();

  const currentVersionCode = Constants.expoConfig?.android?.versionCode ?? 1;
  if (rel && rel.version_code > currentVersionCode) {
    latestRelease = rel as AppRelease;
  }

  return { profile, latestRelease };
}
