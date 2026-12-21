import crypto from 'crypto';

function getCloudinaryConfig() {
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '';
  const apiKey = process.env.CLOUDINARY_API_KEY || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET || '';
  const defaultFolder = process.env.CLOUDINARY_FOLDER || 'boxkhel/grounds';

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary credentials are not configured on the server.');
  }

  return { cloudName, apiKey, apiSecret, defaultFolder };
}

function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

/**
 * Extracts the Cloudinary public_id from a standard res.cloudinary.com image URL.
 * Returns null if the URL does not belong to this Cloudinary cloud.
 */
export function extractCloudinaryPublicId(url: string): string | null {
  if (!url || typeof url !== 'string') return null;

  try {
    const cloudName =
      process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '';
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('cloudinary.com')) return null;
    if (cloudName && !parsed.pathname.startsWith(`/${cloudName}/`)) return null;

    // Path format: /<cloudName>/image/upload/[transformations/][v123456/]<public_id>.<ext>
    const uploadMarker = '/image/upload/';
    const idx = parsed.pathname.indexOf(uploadMarker);
    if (idx === -1) return null;

    let remainder = parsed.pathname.slice(idx + uploadMarker.length);
    // Strip optional version segment (e.g. v1700000000/)
    remainder = remainder.replace(/^v\d+\//, '');
    // If there are transformation segments before v123456 or public_id, handle v\d+ anywhere in path
    const versionMatch = remainder.match(/(?:^|\/)v\d+\/(.+)$/);
    if (versionMatch) {
      remainder = versionMatch[1];
    }

    // Strip file extension
    const lastDot = remainder.lastIndexOf('.');
    if (lastDot !== -1) {
      remainder = remainder.slice(0, lastDot);
    }

    return remainder ? decodeURIComponent(remainder) : null;
  } catch {
    return null;
  }
}

export async function uploadImageToCloudinary(
  fileOrDataUri: Blob | string,
  folder?: string
): Promise<{ url: string; publicId: string }> {
  const { cloudName, apiKey, apiSecret, defaultFolder } = getCloudinaryConfig();
  const targetFolder = folder || defaultFolder;
  const timestamp = Math.floor(Date.now() / 1000);

  const signature = signParams(
    { folder: targetFolder, timestamp },
    apiSecret
  );

  const formData = new FormData();
  formData.append('file', fileOrDataUri);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', targetFolder);
  formData.append('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.secure_url || !data?.public_id) {
    throw new Error(data?.error?.message || 'Cloudinary upload failed');
  }

  return {
    url: data.secure_url as string,
    publicId: data.public_id as string,
  };
}

export async function deleteCloudinaryImage(urlOrPublicId: string): Promise<boolean> {
  if (!urlOrPublicId) return false;
  const publicId = urlOrPublicId.startsWith('http')
    ? extractCloudinaryPublicId(urlOrPublicId)
    : urlOrPublicId;

  if (!publicId) return false;

  try {
    const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signParams({ public_id: publicId, timestamp }, apiSecret);

    const formData = new FormData();
    formData.append('public_id', publicId);
    formData.append('api_key', apiKey);
    formData.append('timestamp', String(timestamp));
    formData.append('signature', signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json().catch(() => null);
    return Boolean(res.ok && (data?.result === 'ok' || data?.result === 'not found'));
  } catch (err) {
    console.error('Cloudinary delete error:', err);
    return false;
  }
}

export async function deleteCloudinaryImages(urls: string[]): Promise<void> {
  const unique = Array.from(new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('http'))));
  if (unique.length === 0) return;
  await Promise.allSettled(unique.map((u) => deleteCloudinaryImage(u)));
}
