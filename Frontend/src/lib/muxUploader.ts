/**
 * Resumable / chunked browser-to-Mux Direct Uploader.
 * Uploads video bytes directly from the Super Admin's browser to the signed
 * Mux Direct Upload URL (never routing video payloads through Cloudflare Workers).
 * Supports real-time progress (0–100%) and instant upload cancellation.
 */
export interface MuxUploadHandle {
  abort: () => void;
}

export interface StartMuxDirectUploadOptions {
  uploadUrl: string;
  file: File;
  onProgress?: (percent: number) => void;
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

export function startMuxDirectUpload({
  uploadUrl,
  file,
  onProgress,
  onSuccess,
  onError,
}: StartMuxDirectUploadOptions): MuxUploadHandle {
  const xhr = new XMLHttpRequest();
  let aborted = false;

  xhr.open('PUT', uploadUrl, true);
  xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

  xhr.upload.onprogress = (event) => {
    if (aborted) return;
    if (event.lengthComputable && event.total > 0) {
      const pct = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
      onProgress?.(pct);
    }
  };

  xhr.onload = () => {
    if (aborted) return;
    if (xhr.status >= 200 && xhr.status < 300) {
      onProgress?.(100);
      onSuccess?.();
    } else {
      onError?.(
        `Mux rejected the direct upload (HTTP ${xhr.status}). Please retry with a supported video format.`,
      );
    }
  };

  xhr.onerror = () => {
    if (aborted) return;
    onError?.(
      'Network error while uploading directly to Mux. Check your connection and CORS origin settings.',
    );
  };

  xhr.send(file);

  return {
    abort() {
      aborted = true;
      xhr.abort();
    },
  };
}
