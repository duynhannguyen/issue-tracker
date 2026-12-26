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
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import toast from "react-hot-toast";
import SimpleMDE from "react-simplemde-editor";
import { z } from "zod";
import {
  ErrorMessage,
  PriorityLabel,
  Spinner,
  StatusBadge,
} from "@/app/_components";
import { apiErrorMessage } from "@/app/helper/apiErrorMessage";
import { reread } from "@/app/helper/reread";
import { createIssueSchema, updateIssueSchema } from "@/app/validationSchema";
import { PRIORITIES, STATUSES } from "@/lib/labels";

type IssueFormProps = { groupId: number; issue?: Issue };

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

const IssueForm = ({ groupId, issue }: IssueFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = useId();
  const [error, setError] = useState("");
  const [isSubmitting, setSubmitting] = useState(false);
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
    },
  });

  const onSubmit = handleSubmit(async (data) => {
    setSubmitting(true);
    setError("");
    try {
      if (issue) {
        // Send only what this person changed, so that saving a new title
        // doesn't undo a status that someone else set in the meantime.
        const changes = Object.fromEntries(
          Object.entries(data).filter(([field]) => field in dirtyFields)
        );
        await axios.patch(`/api/issue/${issue.id}`, changes);
        reread(queryClient, ["activity", issue.id]);
        toast.success("Issue updated");
        router.push(`/issues/${issue.id}`);
      } else {
        await axios.post("/api/issue", { ...data, groupId });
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
      </Flex>

      <div>
        <Label id={`${id}-description`}>Description</Label>
        <Controller
          name="description"
          control={control}
          render={({ field: { value, onChange, onBlur } }) => (
            <SimpleMDE
              options={editorOptions}
              value={value}
              onChange={onChange}
              onBlur={onBlur}
              getCodemirrorInstance={(editor) =>
                editor
                  .getInputField()
                  .setAttribute("aria-labelledby", `${id}-description`)
              }
            />
          )}
        />
        <ErrorMessage>{errors.description?.message}</ErrorMessage>
      </div>

      <Button type="submit" disabled={isSubmitting}>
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
