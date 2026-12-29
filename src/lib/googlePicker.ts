/**
 * Client-side Google Picker widget loader and Google Drive v3 helpers.
 * Note: Google Picker uses the OAuth access token directly — no developer API key is used.
 */

export type PickerFilterMode = 'all' | 'audio' | 'midi' | 'projects';

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  iconUrl?: string;
  url?: string;
}

export interface DriveFileMetadata {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export class DriveAuthError extends Error {
  public readonly status = 401;
  constructor(message = 'Your Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export type ClassifiedDriveFile = 'audio' | 'midi' | 'project' | 'library-bundle' | 'settings-backup' | 'other';

export function classifyDriveFileName(name: string, mimeType = ''): ClassifiedDriveFile {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (lower.endsWith('.mid') || lower.endsWith('.midi') || mime.includes('audio/midi') || mime.includes('audio/x-midi')) {
    return 'midi';
  }
  if (lower.endsWith('.aceproj')) {
    return 'project';
  }
  if (
    lower.endsWith('.wav') ||
    lower.endsWith('.mp3') ||
    lower.endsWith('.ogg') ||
    lower.endsWith('.m4a') ||
    lower.endsWith('.flac') ||
    lower.endsWith('.aac') ||
    lower.endsWith('.webm') ||
    mime.startsWith('audio/')
  ) {
    return 'audio';
  }
  if (lower.endsWith('.json') || mime === 'application/json') {
    return 'project';
  }
  return 'other';
}

export function getPickerMimeTypes(mode: PickerFilterMode): string {
  switch (mode) {
    case 'audio':
      return 'audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/flac,audio/aac,audio/webm';
    case 'midi':
      return 'audio/midi,audio/x-midi,application/x-midi';
    case 'projects':
      return 'application/json,text/plain,application/octet-stream';
    case 'all':
    default:
      return [
        'audio/mpeg',
        'audio/wav',
        'audio/x-wav',
        'audio/ogg',
        'audio/mp4',
        'audio/flac',
        'audio/aac',
        'audio/webm',
        'audio/midi',
        'audio/x-midi',
        'application/json',
        'text/plain',
      ].join(',');
  }
}

// Minimal typed surface for Google APIs Picker script
interface GooglePickerDoc {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  iconUrl?: string;
  url?: string;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDoc[];
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GoogleDocsView {
  setIncludeFolders: (include: boolean) => GoogleDocsView;
  setSelectFolderEnabled: (enabled: boolean) => GoogleDocsView;
  setMimeTypes: (mimeTypes: string) => GoogleDocsView;
  setMode: (mode: string) => GoogleDocsView;
}

interface GooglePickerBuilder {
  addView: (view: unknown) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  enableFeature: (feature: string) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

interface GoogleGlobal {
  picker?: {
    PickerBuilder: new () => GooglePickerBuilder;
    DocsView: new (viewId?: string) => GoogleDocsView;
    DocsUploadView: new () => unknown;
    ViewId: { DOCS: string };
    DocsViewMode: { LIST: string; GRID: string };
    Feature: { MULTISELECT_ENABLED: string };
    Action: { PICKED: string; CANCEL: string };
  };
}

interface GapiGlobal {
  load: (api: string, callback: { callback: () => void; onerror?: () => void }) => void;
}

let pickerLoadPromise: Promise<void> | null = null;

function getWindowWithGoogle(): Window & { gapi?: GapiGlobal; google?: GoogleGlobal } {
  return window as unknown as Window & { gapi?: GapiGlobal; google?: GoogleGlobal };
}

/**
 * Loads https://apis.google.com/js/api.js and initializes the `picker` module once.
 */
export function loadGooglePickerApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in the browser.'));
  }
  const win = getWindowWithGoogle();
  if (win.google?.picker?.PickerBuilder) {
    return Promise.resolve();
  }
  if (pickerLoadPromise) return pickerLoadPromise;

  pickerLoadPromise = new Promise<void>((resolve, reject) => {
    const initPickerModule = () => {
      const g = getWindowWithGoogle().gapi;
      if (!g) {
        pickerLoadPromise = null;
        reject(new Error('Google API loader did not initialize.'));
        return;
      }
      g.load('picker', {
        callback: () => {
          if (getWindowWithGoogle().google?.picker?.PickerBuilder) {
            resolve();
          } else {
            pickerLoadPromise = null;
            reject(new Error('Google Picker library failed to load.'));
          }
        },
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error('Could not load Google Picker module.'));
        },
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://apis.google.com/js/api.js"]');
    if (existingScript) {
      if (win.gapi) initPickerModule();
      else {
        existingScript.addEventListener('load', initPickerModule, { once: true });
        existingScript.addEventListener('error', () => {
          pickerLoadPromise = null;
          reject(new Error('Failed to load Google API script.'));
        }, { once: true });
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = initPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error('Failed to load Google API script. Check network or ad-blocker settings.'));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

/**
 * Opens the Google Picker modal and resolves with the selected file(s), or an empty array on cancel.
 */
export async function openGooglePicker(
  accessToken: string,
  options: {
    mode?: PickerFilterMode;
    multiSelect?: boolean;
    includeUpload?: boolean;
    title?: string;
  } = {}
): Promise<PickedDriveFile[]> {
  await loadGooglePickerApi();
  const pickerNs = getWindowWithGoogle().google?.picker;
  if (!pickerNs) {
    throw new Error('Google Picker is unavailable in this browser.');
  }

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  const mode = options.mode ?? 'all';
  const docsView = new pickerNs.DocsView(pickerNs.ViewId.DOCS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(false)
    .setMode(pickerNs.DocsViewMode.LIST);

  // When mode is 'all', leave mimeTypes unfiltered so users can browse custom .aceproj files too.
  if (mode !== 'all') {
    docsView.setMimeTypes(getPickerMimeTypes(mode));
  }

  return new Promise<PickedDriveFile[]>((resolve) => {
    const builder = new pickerNs.PickerBuilder()
      .addView(docsView)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setTitle(options.title || 'Select audio, MIDI, or AIO Studio files from Google Drive')
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerNs.Action.PICKED) {
          const files: PickedDriveFile[] = (data.docs || []).map((doc) => ({
            id: doc.id,
            name: doc.name,
            mimeType: doc.mimeType,
            sizeBytes: doc.sizeBytes,
            iconUrl: doc.iconUrl,
            url: doc.url,
          }));
          resolve(files);
        } else if (data.action === pickerNs.Action.CANCEL) {
          resolve([]);
        }
      });

    if (options.multiSelect) {
      builder.enableFeature(pickerNs.Feature.MULTISELECT_ENABLED);
    }
    if (options.includeUpload !== false) {
      builder.addView(new pickerNs.DocsUploadView());
    }

    const picker = builder.build();
    picker.setVisible(true);
  });
}

function assertOkOrThrowAuth(res: Response, fallbackMessage: string): void {
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`${fallbackMessage} (HTTP ${res.status})`);
  }
}

/**
 * Lists non-trashed files visible to this app (Drive metadata scope / drive.file).
 */
export async function listDriveFiles(accessToken: string, pageSize = 20): Promise<DriveFileMetadata[]> {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    q: 'trashed = false',
  });
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assertOkOrThrowAuth(res, 'Could not list Google Drive files');
  const data = (await res.json()) as { files?: DriveFileMetadata[] };
  return Array.isArray(data.files) ? data.files : [];
}

/**
 * Downloads file content from Google Drive v3 into a browser File object.
 */
export async function downloadDriveFile(
  fileId: string,
  fileName: string,
  mimeType: string,
  accessToken: string
): Promise<File> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  assertOkOrThrowAuth(res, `Could not download "${fileName}" from Google Drive`);
  const blob = await res.blob();
  return new File([blob], fileName, { type: mimeType || blob.type || 'application/octet-stream' });
}

/**
 * Uploads a new file to Google Drive via multipart upload (drive.file scope).
 */
export async function uploadBlobToDrive(
  blob: Blob,
  fileName: string,
  mimeType: string,
  accessToken: string
): Promise<DriveFileMetadata> {
  const metadata = {
    name: fileName,
    mimeType,
  };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob, fileName);

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  assertOkOrThrowAuth(res, `Could not upload "${fileName}" to Google Drive`);
  return (await res.json()) as DriveFileMetadata;
}

/**
 * Permanently deletes a file from Google Drive.
 * Callers MUST obtain explicit user confirmation before invoking this function.
 */
export async function deleteDriveFile(fileId: string, accessToken: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assertOkOrThrowAuth(res, 'Could not delete file from Google Drive');
}
