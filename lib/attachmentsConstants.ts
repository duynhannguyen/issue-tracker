// Constants and pure helpers for file attachments. This file imports nothing,
// so both server and browser code can share it.

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_FILE_SIZE_LABEL = "5 MB";
export const MAX_ATTACHMENTS_PER_COMMENT = 5;
export const MAX_ATTACHMENTS_PER_ISSUE = 10;
export const MAX_PENDING_COMMENT_ATTACHMENTS_PER_USER = 20;
export const MAX_ATTACHMENT_ID_LENGTH = 64;
export const MAX_ATTACHMENT_FILENAME_LENGTH = 200;
export const ATTACHMENT_CLEANUP_BATCH_SIZE = 500;
export const ATTACHMENT_CLEANUP_MAX_BATCHES = 20;
export const STORAGE_DELETE_BATCH_SIZE = 1000;
export const ATTACHMENT_PENDING_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ATTACHMENT_UPLOAD_URL_TTL_SECONDS = 300; // 5 minutes
export const ATTACHMENT_PENDING_DELETE_GRACE_MS =
  (ATTACHMENT_UPLOAD_URL_TTL_SECONDS + 60) * 1000; // 6 minutes
export const ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS = 120; // 2 minutes

// Raster images only — never allow SVG or HTML (Stored XSS risk).
export const INLINE_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const ALLOWED_MIME_TYPES = [
  ...INLINE_IMAGE_MIME_TYPES,
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/json",
] as const;

const EXTENSION_MIME_MAP: Record<string, (typeof ALLOWED_MIME_TYPES)[number]> =
  {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".json": "application/json",
  };

const WINDOWS_CSV_MIME_ALIASES = new Set([
  "application/vnd.ms-excel",
  "application/csv",
  "text/x-csv",
]);

export const ATTACHMENT_ACCEPT_ATTR = [
  ...ALLOWED_MIME_TYPES,
  ...Object.keys(EXTENSION_MIME_MAP),
].join(",");

export type AttachmentDto = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  canDelete?: boolean;
};

export function isAllowedMimeType(mimeType: string): boolean {
  return (ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * Resolves the canonical MIME type for an uploaded file. Falls back to the
 * file extension when the browser reports an empty type or a Windows/Excel CSV
 * alias, without overriding explicitly disallowed types such as SVG or HTML.
 */
export function resolveAttachmentMimeType(file: {
  name?: string;
  type?: string;
}): string {
  const raw = (file.type ?? "").split(";")[0].trim().toLowerCase();
  if (isAllowedMimeType(raw)) return raw;

  const name = (file.name ?? "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot) : "";

  if (ext === ".csv" && (raw === "" || WINDOWS_CSV_MIME_ALIASES.has(raw))) {
    return "text/csv";
  }
  if (raw === "" && ext in EXTENSION_MIME_MAP) {
    return EXTENSION_MIME_MAP[ext];
  }
  return raw;
}

export function isImageMimeType(mimeType: string): boolean {
  return (INLINE_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

/** Shortens a filename to the limit and keeps its extension. */
function truncateFilename(name: string): string {
  if (name.length <= MAX_ATTACHMENT_FILENAME_LENGTH) return name;
  const extension = /\.[^.]{1,20}$/.exec(name)?.[0] ?? "";
  const stem = name
    .slice(0, MAX_ATTACHMENT_FILENAME_LENGTH - extension.length)
    // Half of a surrogate pair makes `encodeURIComponent` throw.
    .replace(/[\uD800-\uDBFF]$/, "");
  return stem + extension;
}

/**
 * Strips path separators, quotes, control chars, and NUL for safe headers, and
 * shortens long names.
 */
export function sanitizeFilename(name: string): string {
  const base = name.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "")
    .trim();
  return truncateFilename(cleaned) || "file";
}

/**
 * Adds the extension of the declared type when the name has another one. A
 * download keeps its name, so `invoice.exe` must not pass as a PDF.
 */
export function matchFilenameToType(
  filename: string,
  mimeType: (typeof ALLOWED_MIME_TYPES)[number]
): string {
  const dot = filename.lastIndexOf(".");
  const extension = dot >= 0 ? filename.slice(dot).toLowerCase() : "";
  if (
    Object.hasOwn(EXTENSION_MIME_MAP, extension) &&
    EXTENSION_MIME_MAP[extension] === mimeType
  ) {
    return filename;
  }
  const canonical = Object.keys(EXTENSION_MIME_MAP).find(
    (key) => EXTENSION_MIME_MAP[key] === mimeType
  );
  return sanitizeFilename(`${filename}${canonical}`);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentUrl(id: string): string {
  return `/api/attachments/${id}`;
}

/** Markdown that shows an image, or links to any other file. */
export function attachmentMarkdown({
  id,
  filename,
  mimeType,
}: Pick<AttachmentDto, "id" | "filename" | "mimeType">): string {
  const label = filename.replace(/[\\[\]`]/g, "\\$&");
  return `${isImageMimeType(mimeType) ? "!" : ""}[${label}](${attachmentUrl(id)})`;
}
