import { defaultServiceServerId, serviceURL } from "../appSettings";
import { resolvePublicAssetUrl } from "../platform/runtime";

// helpers/safeUrl.ts
export function buildSafeURL(
    baseUrl: string,
    path: string | undefined | null,
    allowedHosts: string[] = []
  ): string | null {
    try {
      if (!path) return null;
  
      // Tam URL mi, yoksa relative mi kontrol et
      const url = path.startsWith("http") ? new URL(path) : new URL(path, baseUrl);
  
      // Protokol güvenli mi kontrol et
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        console.warn("Blocked unsafe URL protocol:", url.protocol);
        return null;
      }
  
      // Eğer allowedHosts listesi varsa, hostu kontrol et
      if (allowedHosts.length > 0 && !allowedHosts.includes(url.hostname)) {
        console.warn("Blocked external host:", url.hostname);
        return null;
      }
  
      // URL başarılı şekilde doğrulandı
      return url.href;
    } catch (err) {
      console.warn("Invalid URL:", err);
      return null;
    }
  }
  

// Missing artwork must not send profile IDs, account names or places to
// a third-party avatar service. Use assets shipped with this app.
export function generatePlaceImage(_seed?: unknown): string {
  return resolvePublicAssetUrl('/images/icons/dott/nav-places.avif');
}

export type AvatarUser = {
  id?: unknown;
  public_id?: unknown;
  displayname?: unknown;
  name?: unknown;
  username?: unknown;
  avatar?: unknown;
  profile_image_url?: unknown;
  avatar_url?: unknown;
};

const avatarColors = ['#3067ac', '#00796d', '#8950ac', '#b33e60', '#935320', '#455bb2', '#357442', '#74514a'];

export function generateFallbackImage(seed?: unknown, name?: unknown): string {
  let hash = 0;
  for (const char of String(seed ?? name ?? '')) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const color = avatarColors[Math.abs(hash) % avatarColors.length];
  // Only letters and digits enter the SVG. Identifiers only select the color.
  const words = typeof name === 'string' ? name.match(/[\p{L}\p{N}]+/gu) ?? [] : [];
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  const initials = letters.map(word => Array.from(word)[0].toUpperCase()).join('');
  const content = initials
    ? `<text x="50" y="65" font-family="Arial,sans-serif" font-size="42" font-weight="600" text-anchor="middle">${initials}</text>`
    : '<circle cx="50" cy="37" r="17"/><path d="M18 82a32 24 0 0 1 64 0Z"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100" fill="white"><rect width="100" height="100" fill="${color}"/>${content}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function avatarFallback(user?: AvatarUser | null): string {
  const name = user?.displayname || user?.name || user?.username;
  return generateFallbackImage(user?.public_id ?? user?.id ?? user?.username, name);
}

function imageURL(path: unknown): string | null {
  if (typeof path !== 'string' || !path.trim()) return null;
  try {
    const url = new URL(path, serviceURL[defaultServiceServerId]);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    // A malformed thumbnail can still have a valid original.
  }
  return null;
}

type AvatarFile = {
  url?: unknown;
  variants?: { image?: Record<string, string | { url?: unknown }> };
};

export function avatarSources(user?: AvatarUser | null, variant = 'small'): string[] {
  const avatar = user?.avatar;
  const media = avatar as (AvatarFile & { file?: AvatarFile }) | undefined;
  const paths: unknown[] = [];
  for (const size of new Set([variant, 'small', 'thumbnail', 'medium', 'large', 'icon', 'original'])) {
    for (const source of [media?.file, media]) {
      const image = source?.variants?.image?.[size];
      paths.push(typeof image === 'string' ? image : image?.url);
    }
  }
  paths.push(typeof avatar === 'string' ? avatar : media?.file?.url, media?.url, user?.profile_image_url, user?.avatar_url);
  return [...new Set(paths.map(imageURL).filter((url): url is string => !!url))];
}

export function avatarURL(user?: AvatarUser | null, variant = 'small'): string {
  return avatarSources(user, variant)[0] ?? avatarFallback(user);
}

type ImageSource = {
  url?: unknown;
  variants?: Partial<Record<'image' | 'video', Record<string, { url?: unknown }>>>;
};

export function getSafeImageURL(attachment: unknown, variant = 'small'): string | null {
  if (!attachment || (typeof attachment !== 'object' && typeof attachment !== 'string')) return null;
  const media = attachment as ImageSource & { file?: ImageSource };
  const candidates = typeof attachment === 'string' ? [attachment] : [
    media.file?.variants?.image?.[variant]?.url,
    media.variants?.image?.[variant]?.url,
    media.file?.variants?.video?.[variant]?.url,
    media.variants?.video?.[variant]?.url,
    media.file?.url,
    media.url,
  ];
  for (const path of candidates) {
    const url = imageURL(path);
    if (url) return url;
  }
  return null;
}

export function getSafeImageURLEx(publicId: unknown, attachment: unknown, variant = 'small'): string {
  return getSafeImageURL(attachment, variant) ?? generateFallbackImage(publicId);
}

  export function getImageURL(attachment: unknown, variant: string = "small"): string | null {
    return getSafeImageURL(attachment, variant);
  }


export function formatLastSeen(lastOnline: string): string {
  const now = new Date();
  const lastSeenDate = new Date(lastOnline);
  const diffInMinutes = Math.floor((now.getTime() - lastSeenDate.getTime()) / (1000 * 60));

  if (diffInMinutes < 1) return 'Just now';
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;

  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;

  return 'Recently active';
}

// Read the privacy-preserving years field, with a date fallback for older servers.
export function profileAge(user: { age?: unknown; date_of_birth?: unknown }, today = new Date()): number | null {
  const supplied = Number(user.age);
  if (Number.isInteger(supplied) && supplied >= 18) return supplied;
  if (typeof user.date_of_birth !== 'string') return null;
  const value = user.date_of_birth.split('T')[0];
  const birth = new Date(value);
  if (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== value) return null;
  const age = today.getUTCFullYear() - birth.getUTCFullYear() -
    Number(today.toISOString().slice(5, 10) < value.slice(5, 10));
  return age >= 18 ? age : null;
}

export function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const random = (min: number, max: number): number => Math.random() * (max - min) + min;

export const getLocalizedContent = (content: unknown, languageCode: string): string => {
  if (typeof content === 'string') return content;
  if (!content || typeof content !== 'object') return '';
  const localized = content as Record<string, unknown>;
  const values = [localized[languageCode], localized[languageCode.split('-')[0]], ...Object.values(localized)];
  return values.find((value): value is string => typeof value === 'string' && value.trim() !== '') ?? '';
};

const HTML_BLOCK_TAGS = /<\/(?:p|div|li|blockquote|h[1-6]|section|article|header|footer|ul|ol)>/gi;
const HTML_BREAK_TAGS = /<(?:br|hr)\s*\/?>/gi;
const HTML_REMOVE_TAGS = /<(?:style|script|noscript|iframe|object|embed|svg|math)[\s\S]*?<\/(?:style|script|noscript|iframe|object|embed|svg|math)>/gi;

const decodeHtmlEntities = (value: string): string => value
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&#x27;/gi, "'");

export function htmlToPlainText(input: unknown): string {
  if (typeof input !== 'string' || !input) return '';

  return decodeHtmlEntities(
    input
      .replace(HTML_REMOVE_TAGS, ' ')
      .replace(HTML_BREAK_TAGS, '\n')
      .replace(HTML_BLOCK_TAGS, '\n')
      .replace(/<\/?[^>\n]+>/g, ' ')
      .replace(/[<>]/g, ' ')
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
