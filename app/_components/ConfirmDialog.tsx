"use client";
import { AlertDialog, Button, Flex } from "@radix-ui/themes";
import { type ReactNode, useState } from "react";
import { apiErrorMessage } from "../helper/apiErrorMessage";
import ErrorMessage from "./ErrorMessage";
import Spinner from "./Spinner";

type ConfirmDialogProps = {
  trigger: ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  /** Reject to keep the dialog open and show the reason. */
  onConfirm: () => Promise<void>;
  /** The dialog gives the focus back to its trigger. Use this if that is gone. */
  onCloseAutoFocus?: (event: Event) => void;
};

const ConfirmDialog = ({
  trigger,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCloseAutoFocus,
}: ConfirmDialogProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setIsRunning(true);
    setError("");
    try {
      await onConfirm();
      setIsOpen(false);
    } catch (error) {
      setError(apiErrorMessage(error));
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <AlertDialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (isRunning) return;
        setIsOpen(open);
        setError("");
      }}
    >
      <AlertDialog.Trigger>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Content
        maxWidth="450px"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <AlertDialog.Title>{title}</AlertDialog.Title>
        <AlertDialog.Description>{description}</AlertDialog.Description>
        <div role="alert">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
        <Flex mt="4" gap="3" justify="end">
          <AlertDialog.Cancel>
            <Button variant="soft" color="gray" disabled={isRunning}>
              Cancel
            </Button>
          </AlertDialog.Cancel>
          <Button color="red" onClick={confirm} disabled={isRunning}>
            {confirmLabel}
            {isRunning && <Spinner />}
          </Button>
        </Flex>
      </AlertDialog.Content>
    </AlertDialog.Root>
  );
};

export default ConfirmDialog;
