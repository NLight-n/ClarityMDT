export const LIBRARY_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (matches case attachments limit)

export const LIBRARY_ALLOWED_TYPES = [
  // PDFs (Articles)
  "application/pdf",
  // Images
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  // Office / Documents (Others)
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  // Short videos (<10MB) (Others)
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
];

export const LIBRARY_ALLOWED_EXTENSIONS = [
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".svg",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".txt",
  ".csv",
  ".mp4",
  ".webm",
  ".mov",
  ".ogg",
];

export const LIBRARY_ACCEPT_ATTR = LIBRARY_ALLOWED_EXTENSIONS.join(",");

export type LibraryCategoryValue = "ARTICLES" | "IMAGES" | "OTHERS";

export function detectLibraryCategory(
  fileName: string,
  fileType: string
): LibraryCategoryValue {
  const lowerName = fileName.toLowerCase();
  const lowerType = (fileType || "").toLowerCase();

  if (lowerType === "application/pdf" || lowerName.endsWith(".pdf")) {
    return "ARTICLES";
  }

  if (
    lowerType.startsWith("image/") ||
    /\.(jpg|jpeg|png|gif|webp|svg)$/.test(lowerName)
  ) {
    return "IMAGES";
  }

  return "OTHERS";
}

export function isLibraryFileAllowed(fileName: string, fileType: string): boolean {
  const ext = "." + (fileName.split(".").pop()?.toLowerCase() || "");
  return (
    LIBRARY_ALLOWED_TYPES.includes((fileType || "").toLowerCase()) ||
    LIBRARY_ALLOWED_EXTENSIONS.includes(ext)
  );
}

export function isVideoFile(fileName: string, fileType: string): boolean {
  const lowerName = fileName.toLowerCase();
  const lowerType = (fileType || "").toLowerCase();
  return (
    lowerType.startsWith("video/") ||
    /\.(mp4|webm|mov|ogg)$/.test(lowerName)
  );
}

export function canManageLibraryRole(role?: string | null): boolean {
  return role === "Admin" || role === "Coordinator" || role === "Consultant";
}

export function formatLibraryFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}
