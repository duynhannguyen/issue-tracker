import z from "zod";
import { MAX_ID } from "@/lib/id";

const statusEnum = ["OPEN", "IN_PROGRESS", "CLOSED"] as const;
const priorityEnum = ["HIGH", "MEDIUM", "LOW"] as const;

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
  assignedToUserId: z
    .string()
    .min(1)
    .refine(hasNoNul, "Assignee must be a group member")
    .nullable()
    .optional(),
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

// Strict, so that a body with both is refused instead of guessed.
export const markReadSchema = z.union([
  z.object({ issueId: z.number().int().positive().max(MAX_ID) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);
