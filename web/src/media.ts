import { projectSlug } from './project-paths';
import type { RunArtifact } from './types';

const MEDIA_TYPES: Partial<Record<string, string>> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heic: 'image/heic',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/m4a', flac: 'audio/flac',
};

const EXTENSIONS: Partial<Record<string, string>> = {
  'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a',
  'application/json': 'json', 'text/plain': 'txt',
};

function extensionOf(path: string): string {
  return /\.([a-z0-9]{1,5})$/i.exec(path)?.[1].toLowerCase() ?? '';
}

/** The media type a file's extension stands for, when it is one the app can show. */
export function mediaType(path: string): string | undefined {
  return MEDIA_TYPES[extensionOf(path)];
}

function extensionFor(contentType: string | undefined): string {
  if (!contentType) return '';
  const type = contentType.split(';')[0].trim();
  return EXTENSIONS[type] ?? Object.entries(MEDIA_TYPES).find(([, value]) => value === type)?.[0] ?? '';
}

/** A file name a person can recognize later. Published results are stored under their hash. */
export function downloadName(label: string, artifact: Pick<RunArtifact, 'path' | 'content_type'>): string {
  const extension = extensionOf(artifact.path) || extensionFor(artifact.content_type);
  return `${projectSlug(label)}${extension ? `.${extension}` : ''}`;
}

/** Hands a file to the browser's own save flow. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
