import axios from "axios";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import {
  type AttachmentDto,
  isAllowedMimeType,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  resolveAttachmentMimeType,
  sanitizeFilename,
} from "@/lib/attachmentsConstants";

/** User-facing client validation or storage PUT error during file upload. */
export class AttachmentUploadError extends Error {}

export function uploadErrorMessage(error: unknown): string {
  if (error instanceof AttachmentUploadError) return error.message;
  return apiErrorMessage(error);
}

/**
 * Best-effort cleanup of an abandoned PENDING attachment row so failed uploads
 * or closed forms do not occupy the user's quota for 24 hours.
 */
export async function deletePendingAttachment(
  id: string,
  { keepalive = false }: { keepalive?: boolean } = {}
): Promise<void> {
  try {
    await fetch(`/api/attachments/${encodeURIComponent(id)}?pending=1`, {
      method: "DELETE",
      keepalive,
    });
  } catch {
    // Abandoned PENDING rows are still swept by the daily cleanup cron.
  }
}

/** Validates, gets a presigned R2 URL, uploads straight to R2, and optionally finalizes. */
export async function uploadAttachment({
  issueId,
  file,
  scope,
}: {
  issueId: number;
  file: File;
  scope: "issue" | "comment";
}): Promise<AttachmentDto> {
  const mimeType = resolveAttachmentMimeType(file);
  if (!isAllowedMimeType(mimeType)) {
    throw new AttachmentUploadError(
      `Unsupported file type: ${mimeType || "unknown"}`
    );
  }
  if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
    throw new AttachmentUploadError(
      `File must be between 1 byte and ${MAX_FILE_SIZE_LABEL}`
    );
  }

  const { data } = await axios.post<{
    attachment: AttachmentDto;
    uploadUrl: string;
  }>(`/api/issue/${issueId}/attachments/presign`, {
    filename: sanitizeFilename(file.name),
    mimeType,
    size: file.size,
    scope,
  });

  // Closing the tab now would leave the row in the quota for 24 hours. A page kept
  // in the back/forward cache (`persisted`) can come back and still use it.
  const onPageHide = (event: PageTransitionEvent) => {
    if (event.persisted) return;
    void deletePendingAttachment(data.attachment.id, { keepalive: true });
  };
  window.addEventListener("pagehide", onPageHide);
  try {
    let putResponse: Response;
    try {
      putResponse = await fetch(data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType },
        body: file,
      });
    } catch {
      throw new AttachmentUploadError("Upload to storage failed");
    }
    if (!putResponse.ok) {
      throw new AttachmentUploadError("Upload to storage failed");
    }

    if (scope === "issue") {
      const completed = await axios.post<{ attachment: AttachmentDto }>(
        `/api/attachments/${data.attachment.id}/complete`
      );
      return completed.data.attachment;
    }

    return data.attachment;
  } catch (error) {
    await deletePendingAttachment(data.attachment.id);
    throw error;
  } finally {
    window.removeEventListener("pagehide", onPageHide);
  }
}
