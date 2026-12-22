"use client";
import { Button, Flex, Text, TextArea } from "@radix-ui/themes";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ErrorMessage, Spinner } from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";

type Props = {
  initialBody?: string;
  submitLabel: string;
  /** Reject to keep the text and show the reason. */
  onSubmit: (body: string) => Promise<void>;
  /** Only when editing: adds a Cancel button, and Escape calls it too. */
  onCancel?: () => void;
  autoFocus?: boolean;
};

const CommentForm = ({
  initialBody = "",
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
}: Props) => {
  const [body, setBody] = useState(initialBody);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  // `disabled` waits for the next render, too late for a quick second click.
  const isBusy = useRef(false);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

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
    try {
      await onSubmit(body);
      setBody("");
    } catch (error) {
      setError(apiErrorMessage(error));
    } finally {
      isBusy.current = false;
      setIsSending(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        // While an input method is composing a letter, Escape belongs to it.
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && !isSending) onCancel?.();
      }}
      className="space-y-2"
    >
      <TextArea
        ref={textAreaRef}
        aria-label={onCancel ? "Edit comment" : "Write a comment"}
        placeholder="Write a comment…"
        rows={3}
        resize="vertical"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        readOnly={isSending} // Text typed now would be cleared on success.
      />
      <div role="alert">
        <ErrorMessage>{error}</ErrorMessage>
      </div>
      <Flex justify="between" align="center" gap="3" wrap="wrap">
        <Text size="1" color="gray">
          Markdown is supported
        </Text>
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
          <Button type="submit" disabled={isSending || !body.trim()}>
            {submitLabel}
            {isSending && <Spinner />}
          </Button>
        </Flex>
      </Flex>
    </form>
  );
};

export default CommentForm;
