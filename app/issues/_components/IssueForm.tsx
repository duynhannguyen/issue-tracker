"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Issue } from "@prisma/client";
import { Button, Callout, Flex, Select, Text, TextField } from "@radix-ui/themes";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import DOMPurify from "dompurify";
import type { Options } from "easymde";
import "easymde/dist/easymde.min.css";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import SimpleMDE from "react-simplemde-editor";
import { z } from "zod";
import {
  ErrorMessage,
  LabelBadge,
  PriorityLabel,
  Spinner,
  StatusBadge,
} from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import { createIssueSchema, updateIssueSchema } from "@/app/validationSchema";
import { ATTACHMENT_ACCEPT_ATTR } from "@/lib/attachmentsConstants";
import { toIsoDate } from "@/lib/dueDate";
import type { LabelDto } from "@/lib/issueLabelsConstants";
import { PRIORITIES, STATUSES } from "@/lib/labels";
import LabelPicker, { useGroupLabels } from "./LabelPicker";
import { useEditorAttachments } from "./useEditorAttachments";

type IssueFormProps = {
  groupId: number;
  issue?: Issue;
  canAttach?: boolean;
  initialLabelIds?: number[];
};

// The group comes from the page, not from a field.
const newIssueSchema = createIssueSchema.omit({ groupId: true });

type IssueFormData =
  | z.infer<typeof newIssueSchema>
  | z.infer<typeof updateIssueSchema>;

// EasyMDE sets `parent` on the options it receives, but its types leave it out.
type EditorOptions = Options & {
  parent: { markdown: (text: string) => string };
};

// Links open in a new tab, so that a click doesn't lose unsaved text. The author
// must not choose the target, or give the new page access to this one.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName !== "A") return;
  node.setAttribute("target", "_blank");
  node.setAttribute("rel", "noopener noreferrer");
});

// Outside the component: a new object would rebuild the editor on every render.
const editorOptions: Options = {
  // Another member may have written this text, and the preview shows its HTML.
  // EasyMDE edits the HTML after its own `sanitizerFunction`, so clean it last.
  previewRender(this: EditorOptions, text: string) {
    return DOMPurify.sanitize(this.parent.markdown(text));
  },
};

// The default toolbar around its image button, which `IssueForm` replaces.
const toolbarBeforeImage = [
  "bold",
  "italic",
  "heading",
  "|",
  "quote",
  "unordered-list",
  "ordered-list",
  "|",
  "link",
] as const;
const toolbarAfterImage = [
  "|",
  "preview",
  "side-by-side",
  "fullscreen",
  "|",
  "guide",
] as const;

const IssueForm = ({
  groupId,
  issue,
  canAttach,
  initialLabelIds,
}: IssueFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = useId();
  const [error, setError] = useState("");
  const [isSubmitting, setSubmitting] = useState(false);
  const { data: groupLabels } = useGroupLabels(groupId);
  const labelsById = useMemo(
    () => new Map((groupLabels ?? []).map((label) => [label.id, label])),
    [groupLabels]
  );
  // A file belongs to an issue, so a new issue has to be saved first.
  const attachIssueId = canAttach ? issue?.id : undefined;
  const canAttachHere = attachIssueId !== undefined;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { editorRef, addFiles, isUploading, editorProps } =
    useEditorAttachments({ issueId: attachIssueId, disabled: isSubmitting });
  const options = useMemo<Options>(
    () =>
      canAttachHere
        ? {
            ...editorOptions,
            toolbar: [
              ...toolbarBeforeImage,
              {
                name: "image",
                action: () => fileInputRef.current?.click(),
                className: "fa fa-image",
                title: "Attach images or files",
              },
              ...toolbarAfterImage,
            ],
          }
        : editorOptions,
    [canAttachHere]
  );
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, dirtyFields },
  } = useForm<IssueFormData>({
    resolver: zodResolver(issue ? updateIssueSchema : newIssueSchema),
    defaultValues: {
      title: issue?.title ?? "",
      description: issue?.description ?? "",
      status: issue?.status,
      priority: issue?.priority ?? "MEDIUM",
      dueDate: toIsoDate(issue?.dueDate) ?? null,
      labelIds: initialLabelIds ?? [],
    },
  });

  const onSubmit = handleSubmit(async (data) => {
    setSubmitting(true);
    setError("");
    try {
      const liveLabelIds = (ids: number[]) =>
        groupLabels ? ids.filter((labelId) => labelsById.has(labelId)) : ids;
      if (issue) {
        // Send only what this person changed, so that saving a new title
        // doesn't undo a status that someone else set in the meantime.
        const changes = Object.fromEntries(
          Object.entries(data).filter(([field]) =>
            Boolean(dirtyFields[field as keyof typeof dirtyFields])
          )
        );
        if (Array.isArray(changes.labelIds)) {
          changes.labelIds = liveLabelIds(changes.labelIds);
        }
        await axios.patch(`/api/issue/${issue.id}`, changes);
        reread(queryClient, ["activity", issue.id]);
        toast.success("Issue updated");
        router.push(`/issues/${issue.id}`);
      } else {
        await axios.post("/api/issue", {
          ...data,
          ...(Array.isArray(data.labelIds) && {
            labelIds: liveLabelIds(data.labelIds),
          }),
          groupId,
        });
        toast.success("Issue created");
        router.push(`/dashboard/groups/${groupId}/issues`);
      }
      router.refresh();
    } catch (error) {
      setSubmitting(false);
      setError(apiErrorMessage(error));
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4 p-4">
      {error && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      )}

      <div>
        <Label htmlFor={`${id}-title`}>Title</Label>
        <TextField.Root id={`${id}-title`} {...register("title")} />
        <ErrorMessage>{errors.title?.message}</ErrorMessage>
      </div>

      <Flex gap="4" wrap="wrap">
        <div>
          <Label htmlFor={`${id}-priority`}>Priority</Label>
          <Controller
            name="priority"
            control={control}
            render={({ field }) => (
              <Select.Root
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                disabled={issue?.status === "CLOSED"}
              >
                <Select.Trigger id={`${id}-priority`} />
                <Select.Content variant="soft" color="gray">
                  {PRIORITIES.map((priority) => (
                    <Select.Item key={priority} value={priority}>
                      <PriorityLabel priority={priority} />
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            )}
          />
        </div>
        {issue && (
          <div>
            <Label htmlFor={`${id}-status`}>Status</Label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select.Root
                  name={field.name}
                  value={field.value}
                  onValueChange={field.onChange}
                >
                  <Select.Trigger id={`${id}-status`} />
                  <Select.Content variant="soft" color="gray">
                    {STATUSES.map((status) => (
                      <Select.Item key={status} value={status}>
                        <StatusBadge status={status} />
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select.Root>
              )}
            />
          </div>
        )}
        <div>
          <Label htmlFor={`${id}-dueDate`}>Due date</Label>
          <Controller
            name="dueDate"
            control={control}
            render={({ field }) => (
              <Flex align="center" gap="2">
                <input
                  id={`${id}-dueDate`}
                  type="date"
                  value={field.value ?? ""}
                  onBlur={field.onBlur}
                  onChange={(event) =>
                    field.onChange(event.target.value || null)
                  }
                  className="rounded border border-[--gray-7] bg-[--color-surface] px-2 py-1 text-sm text-[--gray-12] focus:border-[--accent-8] focus:outline-none"
                />
                {field.value && (
                  <Button
                    type="button"
                    variant="ghost"
                    color="gray"
                    size="1"
                    aria-label="Clear due date"
                    onClick={() => field.onChange(null)}
                  >
                    Clear
                  </Button>
                )}
              </Flex>
            )}
          />
          <ErrorMessage>{errors.dueDate?.message}</ErrorMessage>
        </div>
      </Flex>

      <div>
        <Label id={`${id}-labels`}>Labels</Label>
        <Controller
          name="labelIds"
          control={control}
          render={({ field }) => {
            const selectedIds = field.value ?? [];
            const selectedLabels = selectedIds
              .map((labelId) => labelsById.get(labelId))
              .filter((label): label is LabelDto => label !== undefined);
            return (
              <Flex align="center" gap="2" wrap="wrap">
                <LabelPicker
                  groupId={groupId}
                  selectedIds={selectedIds}
                  onChange={field.onChange}
                  ariaLabelledBy={`${id}-labels`}
                />
                {selectedLabels.map((label) => (
                  <LabelBadge key={label.id} label={label} size="1" />
                ))}
              </Flex>
            );
          }}
        />
        <ErrorMessage>{errors.labelIds?.message}</ErrorMessage>
      </div>

      <div>
        <Label id={`${id}-description`}>Description</Label>
        <Controller
          name="description"
          control={control}
          render={({ field: { value, onChange, onBlur } }) => (
            <SimpleMDE
              {...editorProps}
              options={options}
              value={value}
              onChange={onChange}
              onBlur={onBlur}
              getCodemirrorInstance={(editor) => {
                editorRef.current = editor;
                editor
                  .getInputField()
                  .setAttribute("aria-labelledby", `${id}-description`);
              }}
            />
          )}
        />
        {canAttachHere && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ATTACHMENT_ACCEPT_ATTR}
              aria-label="Attach files to description"
              className="hidden"
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            <Text size="1" color="gray" role="status">
              {isUploading
                ? "Uploading…"
                : "Use the image button, paste, or drop to attach files."}
            </Text>
          </>
        )}
        <ErrorMessage>{errors.description?.message}</ErrorMessage>
      </div>

      <Button type="submit" disabled={isSubmitting || isUploading}>
        {issue ? "Save changes" : "Create issue"}
        {isSubmitting && <Spinner />}
      </Button>
    </form>
  );
};

const Label = (props: { id?: string; htmlFor?: string; children: string }) => (
  <Text as="label" size="2" weight="bold" mb="1" className="block" {...props} />
);

export default IssueForm;
