import { z } from "zod";

export const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function chatRequestSchema(maxQueryLength: number) {
  return z.object({
    sessionId: z
      .string()
      .regex(SESSION_ID_PATTERN, "must be 1-64 characters: letters, digits, '_' or '-'"),
    question: z
      .string()
      .trim()
      .min(1, "is required")
      .max(maxQueryLength, `must have at most ${maxQueryLength} characters`)
  });
}

export function searchRequestSchema(maxQueryLength: number) {
  return z.object({
    query: z.string().trim().min(1, "is required").max(maxQueryLength, `must have at most ${maxQueryLength} characters`),
    limit: z.number().int().min(1).max(20).default(5)
  });
}

export type ChatRequest = z.infer<ReturnType<typeof chatRequestSchema>>;
export type SearchRequest = z.infer<ReturnType<typeof searchRequestSchema>>;
