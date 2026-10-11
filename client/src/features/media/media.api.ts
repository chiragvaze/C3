import { API_BASE_URL, ApiRequestError } from '../../services/apiClient';
import type { ApiResponse } from '../../types/api.types';

/**
 * Image upload for the article editor (docs/API.md §15).
 *
 * The one call that does not go through `request()`: it needs upload
 * progress, which `fetch` does not report, so it uses XMLHttpRequest with the
 * same credentials and error envelope. The image is the request body — no
 * filename is sent, only its extension, which the server checks against the
 * content.
 */

export interface UploadedImage {
  id: string;
  url: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  bytes: number;
}

/** Mirrors the server's defaults; the server is the authority. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES: Record<string, readonly string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

export const ACCEPT_ATTRIBUTE = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

/** Client-side pre-check, for an immediate message. Returns an error or null. */
export function checkImageFile(file: File): string | null {
  const extension = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() : undefined;
  const allowed = ACCEPTED_IMAGE_TYPES[file.type];
  if (!allowed || (extension !== undefined && !allowed.includes(extension))) {
    return 'Choose a JPEG, PNG or WebP image.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > MAX_IMAGE_BYTES) {
    return `Images must be ${String(MAX_IMAGE_BYTES / (1024 * 1024))} MB or smaller.`;
  }
  return null;
}

export function uploadImage(
  file: File,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const extension = file.name.includes('.')
      ? file.name.split('.').pop()?.toLowerCase()
      : undefined;
    const query = extension && /^[a-z]{1,5}$/.test(extension) ? `?ext=${extension}` : '';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}/media/images${query}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('Accept', 'application/json');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };

    xhr.onerror = () => {
      reject(
        new ApiRequestError(
          'NETWORK_ERROR',
          'The upload could not reach the server. Check your connection and try again.',
          0,
        ),
      );
    };
    xhr.onabort = () => {
      reject(new DOMException('Upload cancelled.', 'AbortError'));
    };

    xhr.onload = () => {
      let payload: ApiResponse<{ image: UploadedImage }> | null = null;
      try {
        payload = JSON.parse(xhr.responseText) as ApiResponse<{ image: UploadedImage }>;
      } catch {
        payload = null;
      }
      if (!payload || typeof payload !== 'object' || !('success' in payload)) {
        reject(
          new ApiRequestError(
            'INTERNAL_ERROR',
            'The server returned an unreadable response.',
            xhr.status,
          ),
        );
        return;
      }
      if (!payload.success) {
        reject(
          new ApiRequestError(
            payload.error.code,
            payload.error.message,
            xhr.status,
            payload.error.fields,
          ),
        );
        return;
      }
      resolve(payload.data.image);
    };

    options.signal?.addEventListener('abort', () => {
      xhr.abort();
    });
    xhr.send(file);
  });
}
