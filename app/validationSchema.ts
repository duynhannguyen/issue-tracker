import z from "zod";

const statusEnum = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const priorityEnum = ["HIGH", "MEDIUM", "LOW"] as const;

const title = z.string().trim().min(1, "Title is required").max(255);
const description = z
  .string()
  .trim()
  .min(1, "Description is required")
  .max(65535);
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
  groupName: z.string().trim().min(1, "Group name is required").max(255),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex code")
    .optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().email("Invalid email").min(1, "email is required").max(255),
});
