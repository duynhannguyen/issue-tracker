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
  // Tagged with the server prop so a refresh or LiveRefresh drops the draft cleanly.
  const [draft, setDraft] = useState<{
    base: string | null;
    value: string | null;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const current = draft && draft.base === dueDate ? draft.value : dueDate;

  const saveDate = async (next: string | null) => {
    if (disabled || isSaving || next === current) return;
    if (next === dueDate) {
      setDraft(null);
      return;
    }
    setDraft({ base: dueDate, value: next });
    setIsSaving(true);
    try {
      await axios.patch(`/api/issue/${issueId}`, { dueDate: next });
      toast.success(next ? "Due date updated" : "Due date cleared");
      router.refresh();
      reread(queryClient, ["activity", issueId]);
    } catch (error) {
      setDraft(null);
      toast.error(apiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.validity.badInput) return;
    const raw = event.target.value;
    if (!raw) {
      void saveDate(null);
      return;
    }
    const parsed = parseIsoDate(raw);
    if (!parsed) return;
    // Typing a 4-digit year emits valid intermediate years (e.g. "0002-12-30").
    // Hold them in local draft state until a complete year is entered.
    if (parsed.getUTCFullYear() < MIN_DUE_DATE_YEAR) {
      setDraft({ base: dueDate, value: raw });
      return;
    }
    void saveDate(raw);
  };

  const handleBlur = () => {
    if (!draft || draft.base !== dueDate) return;
    const parsed = draft.value ? parseIsoDate(draft.value) : null;
    if (draft.value && (!parsed || parsed.getUTCFullYear() < MIN_DUE_DATE_YEAR)) {
      setDraft(null);
    }
  };

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <Text as="label" htmlFor={inputId} size="2" weight="bold">
          Due date
        </Text>
        {current && !disabled && (
          <Button
            type="button"
            variant="ghost"
            color="gray"
            size="1"
            disabled={isSaving}
            aria-label="Clear due date"
            onClick={() => void saveDate(null)}
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear
          </Button>
        )}
      </div>
      <input
        id={inputId}
        type="date"
        value={current ?? ""}
        onChange={handleChange}
        onBlur={handleBlur}
        disabled={disabled || isSaving}
        className="w-full rounded border border-[--gray-7] bg-[--color-surface] px-2 py-1.5 text-sm text-[--gray-12] focus:border-[--accent-8] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      />
    </div>
  );
};

export default DueDateSelect;
