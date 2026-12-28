import z from "zod";
import {
  DEFAULT_TOKEN_LIFETIME_DAYS,
  MAX_TOKEN_NAME_LENGTH,
  TOKEN_LIFETIMES_DAYS,
} from "@/lib/apiTokensConstants";
import {
  ALLOWED_MIME_TYPES,
  MAX_ATTACHMENT_FILENAME_LENGTH,
  MAX_ATTACHMENT_ID_LENGTH,
  MAX_ATTACHMENTS_PER_COMMENT,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
} from "@/lib/attachmentsConstants";
import { MAX_BULK_ISSUES } from "@/lib/bulkConstants";
import { DUE_FILTERS, parseIsoDate } from "@/lib/dueDate";
import { MAX_ID, parseId } from "@/lib/id";
import {
  DEFAULT_ISSUE_LIMIT,
  MAX_ISSUE_LIMIT,
  MAX_ISSUE_PAGE,
} from "@/lib/issueApiConstants";
import {
  LABEL_COLORS,
  MAX_LABEL_NAME_LENGTH,
  MAX_LABELS_PER_ISSUE,
} from "@/lib/issueLabelsConstants";
import {
  DIRECTIONS,
  MAX_SEARCH_LENGTH,
  SORT_FIELDS,
} from "@/lib/issueQuery";
import { PRIORITIES, STATUSES } from "@/lib/labels";
import {
  isSafePushEndpoint,
  PUSH_MAX_ENDPOINT_LENGTH,
  PUSH_MAX_KEY_LENGTH,
} from "@/lib/pushConstants";
import { isSingleEmoji } from "@/lib/reactions";

// Postgres can't store the NUL character, so text with one is refused.
const hasNoNul = (value: string) => !value.includes("\u0000");

/** Required text. */
const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max)
    .refine(hasNoNul, "Text contains an invalid character");

const title = text("Title", 255);
const description = text("Description", 65535);
const priority = z.enum(PRIORITIES, {
  errorMap: () => ({ message: "Priority must be HIGH, MEDIUM or LOW" }),
});
const status = z.enum(STATUSES, {
  errorMap: () => ({ message: "Status must be OPEN, IN_PROGRESS, or CLOSED" }),
});

export const isoDateSchema = z
  .string()
  .refine((v) => parseIsoDate(v) !== null, "Invalid due date");

export const labelIdsSchema = z
  .array(z.number().int().positive().max(MAX_ID))
  .max(MAX_LABELS_PER_ISSUE)
  .transform((ids) => Array.from(new Set(ids)));

const dueDateField = isoDateSchema.nullable().optional();
const labelIdsField = labelIdsSchema.optional();

export const createIssueSchema = z.object({
  title,
  description,
  priority,
  groupId: z.number().int().positive(),
  dueDate: dueDateField,
  labelIds: labelIdsField,
});

export const updateIssueSchema = z.object({
  title,
  description,
  status,
  priority,
  dueDate: dueDateField,
  labelIds: labelIdsField,
});

const assigneeId = z
  .string()
  .min(1)
  .refine(hasNoNul, "Assignee must be a group member")
  .nullable();

export const patchIssueSchema = updateIssueSchema.partial().extend({
  assignedToUserId: assigneeId.optional(),
});

export const createGroupSchema = z.object({
  groupName: text("Group name", 255),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex code")
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email").max(255),
});

export const commentSchema = z.object({
  body: text("Comment", 10000),
  parentId: z.number().int().positive().max(MAX_ID).optional(),
  attachmentIds: z
    .array(
      z
        .string()
        .min(1)
        .max(MAX_ATTACHMENT_ID_LENGTH)
        .refine(hasNoNul, "Invalid attachment")
    )
    .max(MAX_ATTACHMENTS_PER_COMMENT)
    .optional(),
});

export const presignAttachmentSchema = z.object({
  filename: text("Filename", MAX_ATTACHMENT_FILENAME_LENGTH),
  mimeType: z.enum(ALLOWED_MIME_TYPES, {
    errorMap: () => ({ message: "Unsupported file type" }),
  }),
  size: z
    .number()
    .int()
    .positive("File must not be empty")
    .max(
      MAX_FILE_SIZE_BYTES,
      `File must be ${MAX_FILE_SIZE_LABEL} or smaller`
    ),
  scope: z.enum(["issue", "comment"]).default("comment"),
});

export const reactionSchema = z.object({
  emoji: z.string().refine(isSingleEmoji, "Invalid emoji"),
});

// Strict, so that a body with both is refused instead of guessed.
export const markReadSchema = z.union([
  z.object({ issueId: z.number().int().positive().max(MAX_ID) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);

const httpsEndpoint = z
  .string()
  .trim()
  .min(1, "Endpoint is required")
  .max(PUSH_MAX_ENDPOINT_LENGTH)
  .refine(hasNoNul, "Invalid endpoint")
  .refine(isSafePushEndpoint, "Invalid push endpoint");

export const pushSubscribeSchema = z.object({
  endpoint: httpsEndpoint,
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(1, "Missing push key")
      .max(PUSH_MAX_KEY_LENGTH)
      .refine(hasNoNul, "Invalid push key"),
    auth: z
      .string()
      .trim()
      .min(1, "Missing push auth key")
      .max(PUSH_MAX_KEY_LENGTH)
      .refine(hasNoNul, "Invalid push auth key"),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: httpsEndpoint,
});

export const createLabelSchema = z.object({
  name: text("Label name", MAX_LABEL_NAME_LENGTH),
  color: z.enum(LABEL_COLORS, {
    errorMap: () => ({ message: "Invalid label color" }),
  }),
});

export const updateLabelSchema = createLabelSchema
  .partial()
  .refine((v) => v.name !== undefined || v.color !== undefined, {
    message: "Nothing to update",
  });

const positiveId = z.number().int().positive().max(MAX_ID);

export const bulkIssueSchema = z.object({
  issueIds: z
    .array(positiveId)
    .min(1, "Select at least one issue")
    .max(
      MAX_BULK_ISSUES,
      `You can update up to ${MAX_BULK_ISSUES} issues at once`
    )
    .transform((ids) => Array.from(new Set(ids))),
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("status"), status }),
    z.object({ type: z.literal("priority"), priority }),
    z.object({ type: z.literal("assign"), assignedToUserId: assigneeId }),
    z.object({ type: z.literal("dueDate"), dueDate: isoDateSchema.nullable() }),
    z.object({ type: z.literal("addLabel"), labelId: positiveId }),
    z.object({ type: z.literal("removeLabel"), labelId: positiveId }),
    z.object({ type: z.literal("delete") }),
  ]),
});

/** A whole number from 1 to `max`, written as text in the URL. */
const queryNumber = (label: string, max: number) =>
  z.string().transform((value, ctx) => {
    const number = parseId(value);
    if (number && number <= max) return number;
    ctx.addIssue({ code: "custom", message: `Invalid ${label}` });
    return z.NEVER;
  });

// Strict, so that a filter with a typo is refused instead of dropped.
export const issueApiQuerySchema = z
  .object({
    groupId: queryNumber("groupId", MAX_ID),
    status: status.optional(),
    priority: priority.optional(),
    assignee: text("Assignee", 255).optional(),
    label: queryNumber("label", MAX_ID).optional(),
    due: z
      .enum(DUE_FILTERS, {
        errorMap: () => ({ message: "Due must be overdue, soon or none" }),
      })
      .optional(),
    q: text("Search", MAX_SEARCH_LENGTH).optional(),
    orderBy: z.enum(SORT_FIELDS).default("createdAt"),
    dir: z.enum(DIRECTIONS).default("desc"),
    page: queryNumber("page", MAX_ISSUE_PAGE).default("1"),
    limit: queryNumber("limit", MAX_ISSUE_LIMIT).default(
      String(DEFAULT_ISSUE_LIMIT)
    ),
  })
  .strict();

export type IssueApiQuery = z.infer<typeof issueApiQuerySchema>;

export const createTokenSchema = z.object({
  name: text("Name", MAX_TOKEN_NAME_LENGTH),
  expiresInDays: z
    .number()
    .refine(
      (days) => (TOKEN_LIFETIMES_DAYS as readonly number[]).includes(days),
      "A token can last 30, 90 or 365 days"
    )
    .default(DEFAULT_TOKEN_LIFETIME_DAYS),
});
