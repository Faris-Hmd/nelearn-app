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

export type SessionType = 'lecture' | 'lab';

export interface TimetableSlotItem {
  id: number;
  department_id: number;
  semester: number;
  course_id: number | null;
  session_type: SessionType;
  title: string;
  title_ar: string | null;
  instructor: string | null;
  instructor_ar: string | null;
  day_of_week: number; // 0 = Sun .. 6 = Sat
  start_time: string;  // "08:00:00" or "08:00"
  end_time: string;
  room: string | null;
}

export type CalendarEventType =
  | 'classes_start'
  | 'classes_end'
  | 'exams_start'
  | 'exams_end'
  | 'results'
  | 'supplementary'
  | 'holiday'
  | 'other';

export interface CalendarEventItem {
  id: number;
  academic_year: string;
  department_id: number | null;
  event_type: CalendarEventType;
  title: string;
  title_ar: string | null;
  notes: string | null;
  notes_ar: string | null;
  event_date: string; // YYYY-MM-DD
  end_date: string | null;
  sort_order: number;
}

export type HomeworkSubmissionMode = 'individual' | 'group';
export type HomeworkGroupFormation = 'student_formed' | 'doctor_assigned';
export type HomeworkGradingMode = 'check' | 'score';
export type HomeworkStatus = 'draft' | 'published' | 'closed';

export interface HomeworkItem {
  id: number;
  course_id: number;
  title: string;
  title_ar: string | null;
  description: string | null;
  attachment_r2_key: string | null;
  attachment_filename: string | null;
  attachment_size_bytes: number | null;
  submission_mode: HomeworkSubmissionMode;
  min_group_size: number;
  max_group_size: number;
  group_formation: HomeworkGroupFormation;
  allowed_extensions: string[];
  max_size_mb: number;
  grading_mode: HomeworkGradingMode;
  max_score: number | null;
  due_at: string;
  allow_late: boolean;
  status: HomeworkStatus;
}

export interface HomeworkGroupItem {
  id: number;
  homework_id: number;
  name: string;
  join_code: string;
  leader_student_id: string | null;
  is_locked: boolean;
}

export interface HomeworkGroupMemberInfo {
  student_id: string;
  full_name: string;
  role: 'leader' | 'member';
  joined_at: string;
  score_override?: number | null;
  checked_override?: boolean | null;
  feedback_override?: string | null;
}

export interface HomeworkSubmissionItem {
  id: number;
  homework_id: number;
  student_id: string;
  group_id: number | null;
  r2_key: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  submitted_at: string;
  is_late: boolean;
  status: 'submitted' | 'graded' | 'returned';
  is_checked: boolean | null;
  score: number | null;
  feedback: string | null;
  graded_at: string | null;
  file_expires_at: string | null;
}
