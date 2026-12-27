"use client";

import type { Editor } from "codemirror";
import { type ClipboardEvent, type DragEvent, useRef, useState } from "react";
import toast from "react-hot-toast";
import { attachmentMarkdown } from "@/lib/attachmentsConstants";
import {
  uploadAttachment,
  uploadErrorMessage,
} from "../[id]/_attachments/uploadAttachment";

/**
 * Uploads files that are pasted, dropped, or picked in the description editor,
 * and writes each one as Markdown where the cursor was. Off without `issueId`.
 */
export function useEditorAttachments({
  issueId,
  disabled,
}: {
  issueId?: number;
  disabled: boolean;
}) {
  const editorRef = useRef<Editor | null>(null);
  const [uploadingCount, setUploadingCount] = useState(0);
  const enabled = issueId !== undefined;

  const addFiles = async (files: File[]) => {
    const editor = editorRef.current;
    if (!enabled || disabled || !editor || files.length === 0) return;
    const doc = editor.getDoc();
    // Follows its place in the text while the person keeps typing after it.
    let bookmark = doc.setBookmark(doc.getCursor());
    setUploadingCount((count) => count + files.length);
    for (const file of files) {
      try {
        const uploaded = await uploadAttachment({
          issueId,
          file,
          scope: "issue",
        });
        const position = bookmark.find() ?? doc.getCursor();
        doc.replaceRange(`${attachmentMarkdown(uploaded)}\n`, position);
        // The next file goes on the line after this one.
        bookmark.clear();
        bookmark = doc.setBookmark({ line: position.line + 1, ch: 0 });
      } catch (error) {
        const message = uploadErrorMessage(error);
        // The same `id` shows a repeated reason, such as a full issue, once.
        toast.error(message, { id: message });
      } finally {
        setUploadingCount((count) => count - 1);
      }
    }
    bookmark.clear();
  };

  // These run in the capture phase, before CodeMirror, which would otherwise
  // paste the content of a dropped text file into the editor.
  const onPasteCapture = (event: ClipboardEvent) => {
    if (!enabled) return;
    // Word and Excel put both text and an image on the clipboard. Keep the text.
    if (event.clipboardData.getData("text/plain").length > 0) return;
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    void addFiles(files);
  };

  const onDragOverCapture = (event: DragEvent) => {
    if (!enabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onDropCapture = (event: DragEvent) => {
    if (!enabled || !event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    void addFiles(Array.from(event.dataTransfer.files));
  };

  return {
    editorRef,
    addFiles,
    isUploading: uploadingCount > 0,
    editorProps: { onPasteCapture, onDragOverCapture, onDropCapture },
  };
}
