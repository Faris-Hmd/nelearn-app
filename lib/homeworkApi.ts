import * as FileSystem from 'expo-file-system/legacy';
import * as Network from 'expo-network';
import * as Sharing from 'expo-sharing';
import { Linking, Platform } from 'react-native';
import { upsertLocalSubmission } from './db';
import { supabase } from './supabase';
import type { HomeworkItem, HomeworkSubmissionItem } from './types';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://yqoxoutzebnznwriicti.supabase.co';
const SUPABASE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  'sb_publishable_MFDAY33zkhgY-LdVA9bRLg_gRPkKQob';
const R2_PUBLIC_URL = (
  process.env.EXPO_PUBLIC_R2_PUBLIC_URL ??
  'https://pub-7d16a3b3c56a4d34aeb35cb0fab3a28b.r2.dev'
).replace(/\/+$/, '');

export function getHomeworkPromptUrl(r2Key: string | null | undefined): string | null {
  if (!r2Key) return null;
  const encoded = r2Key.split('/').map((s) => encodeURIComponent(s)).join('/');
  return `${R2_PUBLIC_URL}/${encoded}`;
}

export function expandAllowedExtensions(list: string[]): string[] {
  const out = new Set<string>();
  for (const raw of list ?? []) {
    const item = String(raw).trim().toLowerCase().replace(/^\./, '');
    if (item === 'image' || item === 'images') {
      out.add('jpg');
      out.add('jpeg');
      out.add('png');
      out.add('webp');
    } else if (item === 'word' || item === 'doc' || item === 'docx') {
      out.add('doc');
      out.add('docx');
    } else if (item) {
      out.add(item);
    }
  }
  return Array.from(out);
}

export function getExtension(filename: string): string {
  const parts = filename.trim().split('.');
  return parts.length >= 2 ? parts[parts.length - 1].toLowerCase() : '';
}

export function inferMimeFromFilename(filename: string, fallback?: string | null): string {
  const ext = getExtension(filename);
  const byExt: Record<string, string> = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    zip: 'application/zip',
    txt: 'text/plain',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  if (fallback && fallback !== 'application/octet-stream') return fallback;
  return byExt[ext] || fallback || 'application/octet-stream';
}

async function callHomeworkEdge<T = any>(payload: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not authenticated');

  const res = await fetch(`${SUPABASE_URL}/functions/v1/homework-upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body as T;
}

async function readUriAsBlob(uri: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => resolve(xhr.response as Blob);
    xhr.onerror = () => reject(new Error('Failed to read selected file from device'));
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

export async function uploadHomeworkSubmission(params: {
  homework: HomeworkItem;
  fileUri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  webFile?: File;
}): Promise<HomeworkSubmissionItem> {
  const net = await Network.getNetworkStateAsync();
  if (!net.isConnected) {
    throw new Error('NO_INTERNET');
  }

  const resolvedMime = inferMimeFromFilename(params.fileName, params.mimeType);
  let uploadBody: File | Blob | null = null;
  let actualSizeBytes = params.sizeBytes;

  if (Platform.OS === 'web' && params.webFile) {
    uploadBody = params.webFile;
    actualSizeBytes = params.webFile.size || actualSizeBytes;
  } else {
    try {
      const blob = await readUriAsBlob(params.fileUri);
      uploadBody = blob;
      if (!actualSizeBytes && blob.size > 0) {
        actualSizeBytes = blob.size;
      }
    } catch {
      // Fallback to FileSystem.uploadAsync below if XHR cannot read the URI
    }
  }

  const presign = await callHomeworkEdge<{
    upload_url: string;
    auth_required?: boolean;
    r2_key: string;
    content_type: string;
    size_bytes: number;
  }>({
    action: 'student_presign_upload',
    homework_id: params.homework.id,
    filename: params.fileName,
    content_type: resolvedMime,
    size_bytes: actualSizeBytes,
  });

  const headers: Record<string, string> = { 'Content-Type': presign.content_type };
  if (presign.auth_required) {
    const { data: sess } = await supabase.auth.getSession();
    if (sess.session?.access_token) {
      headers['Authorization'] = `Bearer ${sess.session.access_token}`;
    }
  }

  if (uploadBody) {
    const putRes = await fetch(presign.upload_url, {
      method: 'PUT',
      headers,
      body: uploadBody,
    });
    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(errText || `Upload failed (${putRes.status})`);
    }
  } else {
    const upRes = await FileSystem.uploadAsync(presign.upload_url, params.fileUri, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers,
    });
    if (upRes.status < 200 || upRes.status >= 300) {
      throw new Error(`Upload failed (${upRes.status})`);
    }
  }

  const confirmed = await callHomeworkEdge<{ submission: HomeworkSubmissionItem }>({
    action: 'student_confirm_upload',
    homework_id: params.homework.id,
    r2_key: presign.r2_key,
    original_filename: params.fileName,
    content_type: presign.content_type,
    size_bytes: actualSizeBytes,
  });

  await upsertLocalSubmission(confirmed.submission);
  return confirmed.submission;
}

export async function openSubmissionFile(submission: HomeworkSubmissionItem): Promise<void> {
  const res = await callHomeworkEdge<{
    url: string;
    auth_required?: boolean;
    filename: string;
    mime_type: string;
  }>({
    action: 'submission_download_url',
    submission_id: submission.id,
  });

  const { data: sess } = await supabase.auth.getSession();
  const authHeaders: Record<string, string> =
    res.auth_required && sess.session?.access_token
      ? { Authorization: `Bearer ${sess.session.access_token}` }
      : {};

  if (Platform.OS === 'web') {
    if (!res.auth_required) {
      await Linking.openURL(res.url);
      return;
    }
    const fRes = await fetch(res.url, { headers: authHeaders });
    if (!fRes.ok) throw new Error(`Download failed (${fRes.status})`);
    const blob = await fRes.blob();
    const blobUrl = URL.createObjectURL(blob);
    await Linking.openURL(blobUrl);
    return;
  }

  const dir = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory}hw_preview/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const safe = submission.original_filename.replace(/[^A-Za-z0-9._\-\u0600-\u06FF]/g, '_');
  const dest = `${dir}${submission.id}_${safe}`;
  const dl = await FileSystem.downloadAsync(res.url, dest, { headers: authHeaders });
  if (dl.status < 200 || dl.status >= 300) {
    if (!res.auth_required) await Linking.openURL(res.url);
    else throw new Error(`Download failed (${dl.status})`);
    return;
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(dl.uri, { mimeType: res.mime_type || undefined });
  } else if (!res.auth_required) {
    await Linking.openURL(res.url);
  }
}
