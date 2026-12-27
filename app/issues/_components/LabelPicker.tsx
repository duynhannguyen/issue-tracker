"use client";
import { Button, Flex, Popover, Text } from "@radix-ui/themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import classNames from "classnames";
import {
  ArrowLeft,
  ChevronDown,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import toast from "react-hot-toast";
import {
  ConfirmDialog,
  ErrorMessage,
  LabelBadge,
  Skeleton,
  Spinner,
} from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import {
  DEFAULT_LABEL_COLOR,
  isLabelColor,
  LABEL_COLORS,
  type LabelColor,
  type LabelDto,
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_GROUP,
  MAX_LABELS_PER_ISSUE,
} from "@/lib/issueLabelsConstants";

type Mode =
  | { type: "list" }
  | { type: "create" }
  | { type: "edit"; label: LabelDto };

function normalizeLabels(
  rows: { id: number; name: string; color: string }[]
): LabelDto[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    color: isLabelColor(row.color) ? row.color : DEFAULT_LABEL_COLOR,
  }));
}

function hasAlertDialogOpen(): boolean {
  return (
    typeof document !== "undefined" &&
    document.querySelector('[role="alertdialog"]') !== null
  );
}

export function useGroupLabels(groupId: number) {
  return useQuery<LabelDto[]>({
    queryKey: ["labels", groupId],
    queryFn: () =>
      axios
        .get(`/api/groups/${groupId}/labels`)
        .then((res) => normalizeLabels(res.data.labels)),
  });
}

type LabelPickerProps = {
  groupId: number;
  selectedIds: number[];
  onChange: (labelIds: number[]) => void;
  disabled?: boolean;
  canManage?: boolean;
  busy?: boolean;
  id?: string;
  ariaLabelledBy?: string;
  fullWidth?: boolean;
  onLabelsChange?: () => void;
  onLabelDeleted?: (labelId: number) => void;
};

const LabelPicker = ({
  groupId,
  selectedIds,
  onChange,
  disabled = false,
  canManage = true,
  busy = false,
  id,
  ariaLabelledBy,
  fullWidth = false,
  onLabelsChange,
  onLabelDeleted,
}: LabelPickerProps) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<Mode>({ type: "list" });
  const [name, setName] = useState("");
  const [color, setColor] = useState<LabelColor>(DEFAULT_LABEL_COLOR);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { data: labels, error, isLoading } = useGroupLabels(groupId);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const filteredLabels = useMemo(() => {
    const list = labels ?? [];
    const query = search.trim().toLowerCase();
    if (!query) return list;
    return list.filter((label) => label.name.toLowerCase().includes(query));
  }, [labels, search]);

  const atGroupLimit = (labels?.length ?? 0) >= MAX_LABELS_PER_GROUP;
  const atIssueLimit = selectedIds.length >= MAX_LABELS_PER_ISSUE;

  const resetPopoverState = () => {
    setMode({ type: "list" });
    setSearch("");
    setName("");
    setColor(DEFAULT_LABEL_COLOR);
    setFormError("");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) resetPopoverState();
  };

  const backToList = () => {
    setMode({ type: "list" });
    setName("");
    setColor(DEFAULT_LABEL_COLOR);
    setFormError("");
  };

  const openCreate = () => {
    setMode({ type: "create" });
    setName(search.trim().slice(0, MAX_LABEL_NAME_LENGTH));
    setColor(DEFAULT_LABEL_COLOR);
    setFormError("");
  };

  const openEdit = (label: LabelDto) => {
    setMode({ type: "edit", label });
    setName(label.name);
    setColor(label.color);
    setFormError("");
  };

  const toggleLabel = (labelId: number) => {
    if (disabled || busy) return;
    if (selectedSet.has(labelId)) {
      onChange(selectedIds.filter((currentId) => currentId !== labelId));
      return;
    }
    if (atIssueLimit) return;
    onChange([...selectedIds, labelId]);
  };

  const saveLabel = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError("Label name is required");
      return;
    }
    setIsSubmitting(true);
    setFormError("");
    try {
      if (mode.type === "create") {
        const res = await axios.post(`/api/groups/${groupId}/labels`, {
          name: trimmed,
          color,
        });
        await reread(queryClient, ["labels", groupId]);
        toast.success("Label created");
        const createdId = res.data?.label?.id;
        if (typeof createdId === "number" && !atIssueLimit && !disabled && !busy) {
          onChange([...selectedIds, createdId]);
        }
      } else if (mode.type === "edit") {
        await axios.patch(`/api/groups/${groupId}/labels/${mode.label.id}`, {
          name: trimmed,
          color,
        });
        await reread(queryClient, ["labels", groupId]);
        onLabelsChange?.();
        toast.success("Label updated");
      }
      backToList();
    } catch (err) {
      setFormError(apiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteLabel = async (labelId: number) => {
    await axios.delete(`/api/groups/${groupId}/labels/${labelId}`);
    await reread(queryClient, ["labels", groupId]);
    if (onLabelDeleted) {
      onLabelDeleted(labelId);
    } else if (selectedSet.has(labelId)) {
      onChange(selectedIds.filter((currentId) => currentId !== labelId));
    }
    onLabelsChange?.();
    toast.success("Label deleted");
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!isSubmitting) void saveLabel();
    }
  };

  const triggerText =
    selectedIds.length > 0 ? `Labels (${selectedIds.length})` : "Labels";

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger>
        <Button
          id={id}
          type="button"
          variant="outline"
          color="gray"
          disabled={disabled && !canManage}
          aria-labelledby={ariaLabelledBy}
          className={classNames(
            "justify-between font-normal",
            fullWidth && "w-full"
          )}
        >
          <span className="flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{triggerText}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Content
        size="1"
        align="start"
        width="260px"
        maxWidth="calc(100vw - 1.5rem)"
        className="border border-[--gray-6] bg-[--color-panel-solid] text-[--gray-12]"
        onInteractOutside={(event) => {
          if (hasAlertDialogOpen()) event.preventDefault();
        }}
        onFocusOutside={(event) => {
          if (hasAlertDialogOpen()) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (hasAlertDialogOpen()) event.preventDefault();
        }}
      >
        {mode.type === "list" ? (
          <div className="flex flex-col gap-2">
            <input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search labels…"
              aria-label="Search labels"
              className="w-full rounded border border-[--gray-6] bg-[--color-surface] px-2 py-1 text-sm text-[--gray-12] placeholder:text-[--gray-9] focus:border-[--accent-8] focus:outline-none"
            />

            <div className="max-h-56 overflow-y-auto">
              {isLoading && (
                <div className="space-y-1.5 py-1">
                  <Skeleton height="1.5rem" />
                  <Skeleton height="1.5rem" />
                </div>
              )}
              {error && (
                <Text size="1" color="red" className="block py-1">
                  Couldn&apos;t load labels
                </Text>
              )}
              {labels && filteredLabels.length === 0 && (
                <Text size="1" color="gray" className="block py-2 text-center">
                  {labels.length === 0 ? "No labels yet." : "No matching labels."}
                </Text>
              )}
              {labels && filteredLabels.length > 0 && (
                <ul className="space-y-0.5">
                  {filteredLabels.map((label) => {
                    const isSelected = selectedSet.has(label.id);
                    const toggleDisabled =
                      disabled || busy || (!isSelected && atIssueLimit);
                    return (
                      <li
                        key={label.id}
                        className="flex items-center gap-1.5 rounded px-1 py-1 hover:bg-[--gray-3]"
                      >
                        <label
                          className={classNames(
                            "flex min-w-0 flex-1 items-center gap-2",
                            toggleDisabled
                              ? "cursor-not-allowed opacity-60"
                              : "cursor-pointer"
                          )}
                          title={
                            disabled
                              ? "You can't edit labels on this issue"
                              : !isSelected && atIssueLimit
                                ? `Maximum ${MAX_LABELS_PER_ISSUE} labels per issue`
                                : undefined
                          }
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={toggleDisabled}
                            onChange={() => toggleLabel(label.id)}
                            className="h-3.5 w-3.5 shrink-0 accent-[--accent-9]"
                          />
                          <span className="min-w-0 flex-1">
                            <LabelBadge label={label} size="1" />
                          </span>
                        </label>
                        {canManage && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`Edit ${label.name}`}
                              disabled={busy}
                              onClick={() => openEdit(label)}
                              className="rounded p-1 text-[--gray-11] hover:bg-[--gray-4] hover:text-[--gray-12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <ConfirmDialog
                              title={`Delete label "${label.name}"?`}
                              description="This removes the label from all issues in this group."
                              confirmLabel="Delete"
                              onConfirm={() => deleteLabel(label.id)}
                              onCloseAutoFocus={(event) => {
                                event.preventDefault();
                                searchInputRef.current?.focus();
                              }}
                              trigger={
                                <button
                                  type="button"
                                  aria-label={`Delete ${label.name}`}
                                  disabled={busy}
                                  className="rounded p-1 text-[--gray-11] hover:bg-[--red-3] hover:text-[--red-11] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              }
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {canManage && (
              <div className="border-t border-[--gray-6] pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  color="gray"
                  size="1"
                  disabled={atGroupLimit || busy}
                  onClick={openCreate}
                  className="w-full justify-start"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Create label
                </Button>
                {atGroupLimit && (
                  <Text size="1" color="gray" className="mt-1 block">
                    Limit of {MAX_LABELS_PER_GROUP} labels reached
                  </Text>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5" onKeyDown={handleFormKeyDown}>
            <div className="flex items-center gap-1.5 border-b border-[--gray-6] pb-2">
              <button
                type="button"
                aria-label="Back to labels"
                disabled={isSubmitting}
                onClick={backToList}
                className="rounded p-1 text-[--gray-11] hover:bg-[--gray-4] hover:text-[--gray-12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[--accent-8]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <Text size="2" weight="bold">
                {mode.type === "create" ? "Create label" : "Edit label"}
              </Text>
            </div>

            <div>
              <input
                type="text"
                autoFocus
                value={name}
                maxLength={MAX_LABEL_NAME_LENGTH}
                onChange={(event) => setName(event.target.value)}
                placeholder="Label name"
                aria-label="Label name"
                disabled={isSubmitting}
                className="w-full rounded border border-[--gray-6] bg-[--color-surface] px-2 py-1 text-sm text-[--gray-12] placeholder:text-[--gray-9] focus:border-[--accent-8] focus:outline-none"
              />
            </div>

            <div>
              <Text size="1" color="gray" mb="1" className="block">
                Color
              </Text>
              <div className="grid grid-cols-5 gap-2">
                {LABEL_COLORS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Color ${swatch}`}
                    aria-pressed={color === swatch}
                    disabled={isSubmitting}
                    onClick={() => setColor(swatch)}
                    style={{ backgroundColor: `var(--${swatch}-9)` }}
                    className={classNames(
                      "h-6 w-6 rounded-full border border-[--gray-7] transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[--accent-8]",
                      color === swatch &&
                        "ring-2 ring-[--gray-12] ring-offset-2 ring-offset-[--color-panel-solid]"
                    )}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Text size="1" color="gray">
                Preview
              </Text>
              <LabelBadge
                label={{ id: 0, name: name.trim() || "Preview", color }}
                size="1"
              />
            </div>

            {formError && (
              <div role="alert">
                <ErrorMessage>{formError}</ErrorMessage>
              </div>
            )}

            <Flex gap="2" justify="end" className="border-t border-[--gray-6] pt-2">
              <Button
                type="button"
                variant="soft"
                color="gray"
                size="1"
                disabled={isSubmitting}
                onClick={backToList}
              >
                Back
              </Button>
              <Button
                type="button"
                size="1"
                disabled={isSubmitting || !name.trim()}
                onClick={() => void saveLabel()}
              >
                {mode.type === "create" ? "Create" : "Save"}
                {isSubmitting && <Spinner />}
              </Button>
            </Flex>
          </div>
        )}
      </Popover.Content>
    </Popover.Root>
  );
};

type IssueLabelsSelectProps = {
  issueId: number;
  groupId: number;
  initialLabels: LabelDto[];
  disabled: boolean;
  canManage?: boolean;
};

export const IssueLabelsSelect = ({
  issueId,
  groupId,
  initialLabels,
  disabled,
  canManage = true,
}: IssueLabelsSelectProps) => {
  const router = useRouter();
  const labelId = useId();
  const { data: groupLabels } = useGroupLabels(groupId);
  const [draft, setDraft] = useState<{
    baseKey: string;
    ids: number[];
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const serverIds = useMemo(
    () => initialLabels.map((label) => label.id),
    [initialLabels]
  );
  const serverKey = useMemo(
    () => serverIds.slice().sort((a, b) => a - b).join(","),
    [serverIds]
  );

  const selectedIds =
    draft && draft.baseKey === serverKey ? draft.ids : serverIds;
  const displayLabels = useMemo(() => {
    const byId = new Map<number, LabelDto>();
    for (const label of initialLabels) byId.set(label.id, label);
    for (const label of groupLabels ?? []) byId.set(label.id, label);
    return selectedIds
      .map((id) => byId.get(id))
      .filter((label): label is LabelDto => label !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [groupLabels, initialLabels, selectedIds]);

  const saveLabels = async (nextIds: number[]) => {
    if (disabled || isSaving) return;
    const nextKey = nextIds.slice().sort((a, b) => a - b).join(",");
    if (nextKey === serverKey) {
      setDraft(null);
      return;
    }
    setDraft({ baseKey: serverKey, ids: nextIds });
    setIsSaving(true);
    try {
      await axios.patch(`/api/issue/${issueId}`, { labelIds: nextIds });
      toast.success("Labels updated");
      router.refresh();
    } catch (error) {
      setDraft(null);
      toast.error(apiErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <Text as="div" id={labelId} size="2" weight="bold" mb="1">
        Labels
      </Text>
      {displayLabels.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {displayLabels.map((label) => (
            <LabelBadge key={label.id} label={label} size="1" />
          ))}
        </div>
      ) : (
        <Text size="1" color="gray" mb="2" className="block">
          None
        </Text>
      )}
      <LabelPicker
        groupId={groupId}
        selectedIds={selectedIds}
        onChange={(nextIds) => void saveLabels(nextIds)}
        disabled={disabled}
        canManage={canManage}
        busy={isSaving}
        ariaLabelledBy={labelId}
        fullWidth
        onLabelsChange={() => router.refresh()}
        onLabelDeleted={(deletedId) => {
          setDraft((prev) =>
            prev && prev.baseKey === serverKey
              ? {
                  baseKey: prev.baseKey,
                  ids: prev.ids.filter((id) => id !== deletedId),
                }
              : null
          );
          router.refresh();
        }}
      />
    </div>
  );
};

export default LabelPicker;
