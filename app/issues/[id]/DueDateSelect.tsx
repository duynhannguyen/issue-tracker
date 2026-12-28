"use client";
import { Button, Text } from "@radix-ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ChangeEvent, useId, useState } from "react";
import toast from "react-hot-toast";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import { parseIsoDate, MIN_DUE_DATE_YEAR } from "@/lib/dueDate";

type DueDateSelectProps = {
  issueId: number;
  dueDate: string | null;
  disabled: boolean;
};

const DueDateSelect = ({ issueId, dueDate, disabled }: DueDateSelectProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const inputId = useId();
  // Separate persisted/in-flight value (tagged with server prop so refresh drops
  // it cleanly) from raw in-progress keyboard input (e.g. "0002-12-30").
  const [committed, setCommitted] = useState<{
    base: string | null;
    value: string | null;
  } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const effectiveCommitted =
    committed && committed.base === dueDate ? committed.value : dueDate;
  const displayValue = editing ?? effectiveCommitted;

  const saveDate = async (next: string | null) => {
    if (disabled || isSaving || next === effectiveCommitted) return;
    const prevCommitted = committed;
    setCommitted({ base: dueDate, value: next });
    setIsSaving(true);
    try {
      await axios.patch(`/api/issue/${issueId}`, { dueDate: next });
      toast.success(next ? "Due date updated" : "Due date cleared");
      router.refresh();
      reread(queryClient, ["activity", issueId]);
    } catch (error) {
      setCommitted(prevCommitted);
      toast.error(apiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.validity.badInput) return;
    const raw = event.target.value;
    if (!raw) {
      setEditing(null);
      void saveDate(null);
      return;
    }
    const parsed = parseIsoDate(raw);
    // Typing a 4-digit year emits partial/sub-1900 years (e.g. "0002-12-30",
    // where parseIsoDate returns null because Date.UTC maps 0..99 to 1900..1999).
    if (!parsed || parsed.getUTCFullYear() < MIN_DUE_DATE_YEAR) {
      setEditing(raw);
      return;
    }
    setEditing(null);
    void saveDate(raw);
  };

  const handleBlur = () => {
    if (editing !== null) setEditing(null);
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <Text as="label" htmlFor={inputId} size="2" weight="bold">
          Due date
        </Text>
        {displayValue && !disabled && (
          <Button
            type="button"
            variant="ghost"
            color="gray"
            size="1"
            disabled={isSaving}
            aria-label="Clear due date"
            onClick={() => {
              setEditing(null);
              void saveDate(null);
            }}
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear
          </Button>
        )}
      </div>
      <input
        id={inputId}
        type="date"
        value={displayValue ?? ""}
        onChange={handleChange}
        onBlur={handleBlur}
        disabled={disabled || isSaving}
        className="w-full rounded border border-[--gray-7] bg-[--color-surface] px-2 py-1.5 text-sm text-[--gray-12] focus:border-[--accent-8] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      />
    </div>
  );
};

export default DueDateSelect;
