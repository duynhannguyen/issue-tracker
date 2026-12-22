import z from "zod";

const statusEnum = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const priorityEnum = ["HIGH", "MEDIUM", "LOW"] as const;

/** Required text. Postgres can't store the NUL character, so it is refused. */
const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max)
    .refine(
      (value) => !value.includes("\u0000"),
      "Text contains an invalid character"
    );

const title = text("Title", 255);
const description = text("Description", 65535);
const priority = z.enum(priorityEnum, {
  errorMap: () => ({ message: "Priority must be HIGH, MEDIUM or LOW" }),
});
const status = z.enum(statusEnum, {
  errorMap: () => ({ message: "Status must be OPEN, IN_PROGRESS, or CLOSED" }),
});

export const createIssueSchema = z.object({
  title,
  description,
  priority,
  groupId: z.number().int().positive(),
});

export const updateIssueSchema = z.object({
  title,
  description,
  status,
  priority,
});

export const patchIssueSchema = updateIssueSchema.partial().extend({
  assignedToUserId: z.string().min(1).nullable().optional(),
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
});
