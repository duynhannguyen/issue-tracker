"use client";

import {
  type ClipboardEvent,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import toast from "react-hot-toast";
import {
  type AttachmentDto,
  MAX_ATTACHMENTS_PER_COMMENT,
} from "@/lib/attachmentsConstants";
import {
  deletePendingAttachment,
  uploadAttachment,
  uploadErrorMessage,
} from "./uploadAttachment";

export function useCommentAttachments({
  enabled,
  disabled = false,
  issueId,
}: {
  enabled: boolean;
  disabled?: boolean;
  issueId?: number;
}) {
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentDto[]>(
    []
  );
  const [uploadingCount, setUploadingCount] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const isUploading = uploadingCount > 0;
  const pendingIdsRef = useRef<Set<string>>(new Set());
  const submittingIdsRef = useRef<Set<string>>(new Set());
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    const cleanupAbandoned = () => {
      for (const id of Array.from(pendingIdsRef.current)) {
        if (submittingIdsRef.current.has(id)) continue;
        pendingIdsRef.current.delete(id);
        void deletePendingAttachment(id, { keepalive: true });
      }
    };
    // A page kept in the back/forward cache comes back with its files still
    // listed in the form, so their rows must stay.
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) cleanupAbandoned();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      unmountedRef.current = true;
      window.removeEventListener("pagehide", onPageHide);
      cleanupAbandoned();
    };
  }, []);

  const addFiles = async (files: File[]) => {
    if (!enabled || disabled || !issueId || files.length === 0) return;
    const remaining =
      MAX_ATTACHMENTS_PER_COMMENT - pendingAttachments.length - uploadingCount;
    if (remaining <= 0) {
      toast.error(
        `A comment can have at most ${MAX_ATTACHMENTS_PER_COMMENT} files`
      );
      return;
    }
    const picked = files.slice(0, remaining);
    if (files.length > remaining) {
      toast.error(
        `A comment can have at most ${MAX_ATTACHMENTS_PER_COMMENT} files. Not attached: ${files.length - remaining}`
      );
    }
    setUploadingCount((count) => count + picked.length);
    for (const file of picked) {
      try {
        const uploaded = await uploadAttachment({
          issueId,
          file,
          scope: "comment",
        });
        if (unmountedRef.current) {
          void deletePendingAttachment(uploaded.id, { keepalive: true });
          continue;
        }
        pendingIdsRef.current.add(uploaded.id);
        setPendingAttachments((current) => [...current, uploaded]);
      } catch (err) {
        if (!unmountedRef.current) {
          toast.error(uploadErrorMessage(err));
        }
      } finally {
        if (!unmountedRef.current) {
          setUploadingCount((count) => count - 1);
        }
      }
    }
  };

  const removeAttachment = async (id: string) => {
    pendingIdsRef.current.delete(id);
    setPendingAttachments((current) =>
      current.filter((item) => item.id !== id)
    );
    await deletePendingAttachment(id);
  };

  const beginSubmit = (ids: string[]) => {
    for (const id of ids) submittingIdsRef.current.add(id);
  };

  const commitSubmit = (ids: string[]) => {
    const submitted = new Set(ids);
    for (const id of ids) {
      submittingIdsRef.current.delete(id);
      pendingIdsRef.current.delete(id);
    }
    setPendingAttachments((current) =>
      current.filter((item) => !submitted.has(item.id))
    );
  };

  const cancelSubmit = (ids: string[]) => {
    for (const id of ids) submittingIdsRef.current.delete(id);
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!enabled || disabled) return;
    // Word and Excel put both text and an image on the clipboard; keep normal
    // text pasting whenever plain text is present.
    if (event.clipboardData.getData("text/plain").length > 0) return;
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    void addFiles(files);
  };

  const onDragOver = (event: DragEvent<HTMLFormElement>) => {
    if (!enabled || !event.dataTransfer.types.includes("Files")) return;
    // Even while disabled: otherwise the browser leaves the page to open the file.
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const onDragLeave = () => setIsDragging(false);

  const onDrop = (event: DragEvent<HTMLFormElement>) => {
    if (!enabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setIsDragging(false);
    // `addFiles` ignores the files while disabled.
    void addFiles(Array.from(event.dataTransfer.files));
  };

  return {
    pendingAttachments,
    isUploading,
    isDragging,
    addFiles,
    removeAttachment,
    beginSubmit,
    commitSubmit,
    cancelSubmit,
    onPaste,
    onDragOver,
    onDragLeave,
    onDrop,
  };
}
