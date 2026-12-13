import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Network from 'expo-network';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import {
  getAllDownloads,
  getCourseDownloads,
  removeDownloadRecord,
  upsertDownload,
} from './db';
import type { MaterialItem } from './types';

const R2_PUBLIC_URL = (
  process.env.EXPO_PUBLIC_R2_PUBLIC_URL ??
  'https://pub-3d49bf9ba13a4da481a31dfab9e45d10.r2.dev'
).replace(/\/+$/, '');

const BASE_DIR = `${FileSystem.documentDirectory ?? ''}nelearn/`;

/**
 * Returns the persistent public Cloudflare R2 URL for any material (usable for
 * offline downloads, NotebookLM, or sharing with classmates).
 */
export function getPublicMaterialUrl(material: MaterialItem): string | null {
  if (material.type === 'link' && material.url) return material.url;
  if (!material.r2_key) return null;
  const encodedPath = material.r2_key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `${R2_PUBLIC_URL}/${encodedPath}`;
}

function safeFilename(material: MaterialItem): string {
  const raw = material.original_filename || `material_${material.id}`;
  const cleaned = raw.replace(/[^A-Za-z0-9._\-\u0600-\u06FF]/g, '_');
  return `${material.id}_v${material.version}_${cleaned}`;
}

export function guessMimeType(material: MaterialItem): string {
  const name = (material.original_filename || material.r2_key || '').toLowerCase();
  if (material.type === 'pdf' || name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (name.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (name.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (name.endsWith('.doc')) return 'application/msword';
  if (name.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (name.endsWith('.zip')) return 'application/zip';
  if (name.endsWith('.txt') || name.endsWith('.md')) return 'text/plain';
  if (material.type === 'video' || name.endsWith('.mp4')) return 'video/mp4';
  if (material.type === 'audio' || name.endsWith('.mp3')) return 'audio/mpeg';
  if (material.type === 'image' || name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return '*/*';
}

export async function checkNetworkForDownload(
  material: MaterialItem,
  wifiOnlyVideos: boolean,
): Promise<{ ok: boolean; reason?: 'offline' | 'wifi_only' }> {
  const state = await Network.getNetworkStateAsync();
  if (!state.isConnected) return { ok: false, reason: 'offline' };
  if (
    wifiOnlyVideos &&
    material.type === 'video' &&
    state.type !== Network.NetworkStateType.WIFI
  ) {
    return { ok: false, reason: 'wifi_only' };
  }
  return { ok: true };
}

export async function downloadMaterial(
  material: MaterialItem,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const downloadUrl = getPublicMaterialUrl(material);
  if (!downloadUrl || !material.r2_key) {
    throw new Error('This item is a web link and does not have an offline file.');
  }

  const courseDir = `${BASE_DIR}course_${material.course_id}/`;
  await FileSystem.makeDirectoryAsync(courseDir, { intermediates: true });

  // Delete older local file if we are updating to a newer version
  if (material.local_uri) {
    await FileSystem.deleteAsync(material.local_uri, { idempotent: true }).catch(() => {});
  }

  const destUri = `${courseDir}${safeFilename(material)}`;
  const resumable = FileSystem.createDownloadResumable(
    downloadUrl,
    destUri,
    {},
    (progress) => {
      if (progress.totalBytesExpectedToWrite > 0 && onProgress) {
        onProgress(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
  );

  const result = await resumable.downloadAsync();
  if (!result || result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
    throw new Error(`Download failed (HTTP ${result?.status ?? 'unknown'})`);
  }

  const info = await FileSystem.getInfoAsync(result.uri);
  const actualSize = info.exists && 'size' in info ? (info.size ?? material.size_bytes ?? 0) : (material.size_bytes ?? 0);

  await upsertDownload(material.id, result.uri, material.version, actualSize);
  onProgress?.(1);
  return result.uri;
}

export async function deleteMaterialDownload(material: MaterialItem): Promise<void> {
  if (material.local_uri) {
    await FileSystem.deleteAsync(material.local_uri, { idempotent: true }).catch(() => {});
  }
  await removeDownloadRecord(material.id);
}

export async function deleteCourseDownloads(courseId: number): Promise<void> {
  const rows = await getCourseDownloads(courseId);
  for (const r of rows) {
    await FileSystem.deleteAsync(r.local_uri, { idempotent: true }).catch(() => {});
    await removeDownloadRecord(r.material_id);
  }
}

export async function deleteAllDownloads(): Promise<void> {
  const rows = await getAllDownloads();
  for (const r of rows) {
    await FileSystem.deleteAsync(r.local_uri, { idempotent: true }).catch(() => {});
    await removeDownloadRecord(r.material_id);
  }
  await FileSystem.deleteAsync(BASE_DIR, { idempotent: true }).catch(() => {});
}

export async function openDownloadedFileExternally(material: MaterialItem): Promise<void> {
  if (!material.local_uri) throw new Error('File is not downloaded yet');

  if (Platform.OS === 'android') {
    const contentUri = await FileSystem.getContentUriAsync(material.local_uri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      type: guessMimeType(material),
    });
    return;
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(material.local_uri);
  }
}

export async function readLocalTextFile(localUri: string): Promise<string> {
  return FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}
