"use client";
import { Button, Flex, Text, TextArea } from "@radix-ui/themes";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import {
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ErrorMessage, Spinner } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import type { MemberDto } from "@/lib/groups";
import {
  decodeMentionsForEditor,
  encodeMentionsForSubmit,
  findMentionQuery,
  insertPlainMention,
  type MentionEntry,
} from "@/lib/mentions";
import {
  CommentAttachmentButton,
  CommentAttachmentChips,
} from "../_attachments/CommentAttachmentPicker";
import { useCommentAttachments } from "../_attachments/useCommentAttachments";
import MentionPopover from "./MentionPopover";

type Props = {
  initialBody?: string;
  /** Resolved names for existing mentions when editing a comment. */
  mentionNames?: Record<string, string>;
  submitLabel: string;
  /** Reject to keep the text and show the reason. */
  onSubmit: (body: string, attachmentIds?: string[]) => Promise<void>;
  /** Only when editing: adds a Cancel button, and Escape calls it too. */
  onCancel?: () => void;
  autoFocus?: boolean;
  groupId?: number;
  issueId?: number;
  canAttach?: boolean;
  placeholder?: string;
  ariaLabel?: string;
};

const CommentForm = ({
  initialBody = "",
  mentionNames,
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
  groupId,
  issueId,
  canAttach = false,
  placeholder,
  ariaLabel,
}: Props) => {
  const [initial] = useState(() =>
    decodeMentionsForEditor(initialBody, mentionNames)
  );
  const [body, setBody] = useState(initial.text);
  const mentionsRef = useRef<MentionEntry[]>(initial.mentions);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [mention, setMention] = useState<{ start: number; query: string } | null>(
    null
  );
  const [activeIndex, setActiveIndex] = useState(0);
  // `disabled` waits for the next render, too late for a quick second click.
  const isBusy = useRef(false);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const pendingCursor = useRef<number | null>(null);
  const attachmentsEnabled = canAttach && !!issueId;

  const {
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
  } = useCommentAttachments({
    enabled: attachmentsEnabled,
    disabled: isSending,
    issueId,
  });

  const { data: members = [] } = useQuery<MemberDto[]>({
    queryKey: ["members", groupId],
    queryFn: () =>
      axios
        .get(`/api/groups/${groupId}/members`)
        .then((res) => res.data.members),
    enabled: !!groupId,
  });

  const query = mention?.query.toLowerCase() ?? "";
  const filteredMembers = mention
    ? members.filter((member) => {
        // Match only on name when present so emails cannot be probed or exposed.
        const target = member.name || member.email || "";
        return target.toLowerCase().includes(query);
      })
    : [];
  const isMentionOpen = !isSending && !!mention && filteredMembers.length > 0;
  const safeActiveIndex = filteredMembers.length
    ? Math.min(activeIndex, filteredMembers.length - 1)
    : 0;

  const updateMention = (text: string, cursor: number) => {
    const next = findMentionQuery(text, cursor);
    if (next?.query !== mention?.query) {
      setActiveIndex(0);
    }
    setMention(next);
  };

  const selectMember = (member: MemberDto) => {
    if (!mention) return;
    const cursor =
      textAreaRef.current?.selectionStart ??
      mention.start + 1 + mention.query.length;
    const label = member.name || member.email || "Someone";
    const next = insertPlainMention(body, mention.start, cursor, label);
    mentionsRef.current = [
      ...mentionsRef.current,
      { name: label, userId: member.id },
    ];
    pendingCursor.current = next.cursor;
    setBody(next.value);
    setMention(null);
    setActiveIndex(0);
  };

  // Run before the browser paints or processes the next keystroke, so fast
  // typing after selecting a mention never jumps the cursor backward.
  useLayoutEffect(() => {
    const cursor = pendingCursor.current;
    const input = textAreaRef.current;
    if (cursor === null || !input) return;
    pendingCursor.current = null;
    input.focus();
    input.setSelectionRange(cursor, cursor);
  }, [body]);

  // Not the `autoFocus` attribute: it leaves the cursor before the old text.
  useEffect(() => {
    const textArea = textAreaRef.current;
    if (!autoFocus || !textArea) return;
    textArea.focus();
    textArea.setSelectionRange(textArea.value.length, textArea.value.length);
  }, [autoFocus]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    isBusy.current = true;
    setIsSending(true);
    setError("");
    // The button is about to be disabled, which would lose the focus.
    textAreaRef.current?.focus();
    const ids = pendingAttachments.map((item) => item.id);
    beginSubmit(ids);
    try {
      await onSubmit(
        encodeMentionsForSubmit(body, mentionsRef.current),
        ids.length > 0 ? ids : undefined
      );
      setBody("");
      mentionsRef.current = [];
      commitSubmit(ids);
      setMention(null);
      setActiveIndex(0);
    } catch (error) {
      cancelSubmit(ids);
      setError(apiErrorMessage(error));
    } finally {
      isBusy.current = false;
      setIsSending(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onKeyDown={(event) => {
        // While an input method is composing a letter, keys belong to it.
        if (event.nativeEvent.isComposing) return;
        if (isMentionOpen) {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex(
              (index) =>
                (Math.min(index, filteredMembers.length - 1) + 1) %
                filteredMembers.length
            );
            return;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex(
              (index) =>
                (Math.min(index, filteredMembers.length - 1) -
                  1 +
                  filteredMembers.length) %
                filteredMembers.length
            );
            return;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            selectMember(filteredMembers[safeActiveIndex]);
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setMention(null);
            return;
          }
        }
        if (event.key === "Escape" && !isSending) onCancel?.();
      }}
      className={`space-y-2 rounded-md transition-colors ${isDragging ? "outline-dashed outline-2 outline-[--accent-8]" : ""}`}
    >
      <div className="relative">
        <TextArea
          ref={textAreaRef}
          aria-label={ariaLabel ?? (onCancel ? "Edit comment" : "Write a comment")}
          placeholder={placeholder ?? "Write a comment…"}
          rows={3}
          resize="vertical"
          value={body}
          onPaste={onPaste}
          onChange={(event) => {
            const { value, selectionStart } = event.target;
            setBody(value);
            updateMention(value, selectionStart ?? value.length);
          }}
          onClick={(event) => {
            const target = event.currentTarget;
            updateMention(
              target.value,
              target.selectionStart ?? target.value.length
            );
          }}
          onKeyUp={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.key === "Escape" ||
              event.key === "ArrowDown" ||
              event.key === "ArrowUp" ||
              event.key === "Enter" ||
              event.key === "Tab"
            ) {
              return;
            }
            const target = event.currentTarget;
            updateMention(
              target.value,
              target.selectionStart ?? target.value.length
            );
          }}
          onBlur={() => setMention(null)}
          readOnly={isSending} // Text typed now would be cleared on success.
        />
        {isMentionOpen && (
          <MentionPopover
            members={filteredMembers}
            activeIndex={safeActiveIndex}
            onSelect={selectMember}
          />
        )}
      </div>
      <CommentAttachmentChips
        attachments={pendingAttachments}
        isUploading={isUploading}
        disabled={isSending}
        onRemove={(id) => void removeAttachment(id)}
      />
      <div role="alert">
        <ErrorMessage>{error}</ErrorMessage>
      </div>
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <Flex align="center" gap="3" wrap="wrap">
          {attachmentsEnabled && (
            <CommentAttachmentButton
              count={pendingAttachments.length}
              disabled={isSending || isUploading}
              onPick={(files) => void addFiles(files)}
            />
          )}
          <Text size="1" color="gray">
            Markdown is supported
            {attachmentsEnabled && ". Paste or drop files to attach them."}
          </Text>
        </Flex>
        <Flex gap="2">
          {onCancel && (
            <Button
              type="button"
              variant="soft"
              color="gray"
              onClick={onCancel}
              disabled={isSending}
            >
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            disabled={isSending || isUploading || !body.trim()}
          >
            {submitLabel}
            {isSending && <Spinner />}
          </Button>
        </Flex>
      </Flex>
    </form>
  );
};

export default CommentForm;
