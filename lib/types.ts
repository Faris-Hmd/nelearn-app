export type MaterialType =
  | 'pdf'
  | 'video'
  | 'audio'
  | 'image'
  | 'slides'
  | 'doc'
  | 'archive'
  | 'link'
  | 'file';

export interface StudentProfile {
  student_id: string;
  full_name: string;
  department_id: number;
  department_code: string;
  department_name_en: string;
  department_name_ar: string | null;
  semester: number;
  google_email: string | null;
  status: string;
  is_admin?: boolean;
}

export interface CourseItem {
  id: number;
  code: string;
  name: string;
  name_ar: string | null;
  description: string | null;
  credit_hours: number | null;
  doctors_label: string;
  chapters_count: number;
  materials_count: number;
  downloaded_count: number;
  completed_count: number;
  updates_count: number;
  downloaded_bytes: number;
}

export interface ChapterItem {
  id: number;
  course_id: number;
  chapter_number: number | null;
  order_index: number;
  title: string;
  published_at: string | null;
}

export interface MaterialItem {
  id: number;
  chapter_id: number;
  course_id: number;
  type: MaterialType;
  title: string;
  r2_key: string | null;
  url: string | null;
  original_filename: string | null;
  size_bytes: number | null;
  duration_sec: number | null;
  page_count: number | null;
  version: number;
  order_index: number;
  // Joined from local_downloads + local_progress
  local_uri: string | null;
  downloaded_version: number | null;
  progress_position: number;
  progress_percent: number;
  completed: boolean;
}

export interface NotificationItem {
  id: number;
  course_id: number | null;
  type: string;
  title: string;
  body: string | null;
  ref_id: number | null;
  created_at: string;
  is_read: boolean;
}

export interface AppRelease {
  version_code: number;
  version_name: string;
  apk_url: string;
  notes_ar: string | null;
  force_update: boolean;
}
