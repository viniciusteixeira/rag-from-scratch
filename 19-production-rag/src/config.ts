import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    PG_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

    OLLAMA_BASE_URL: z.url().default("http://localhost:11434"),
    OLLAMA_EMBED_MODEL: z.string().min(1).default("nomic-embed-text"),
    OLLAMA_CHAT_MODEL: z.string().min(1).default("llama3.2:3b"),

    LLM_PROVIDER: z.enum(["ollama", "anthropic"]).default("ollama"),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().min(1).default("claude-haiku-4-5"),
    ANTHROPIC_API_URL: z.url().default("https://api.anthropic.com/v1/messages"),

    RETRIEVAL_TOP_K: z.coerce.number().int().min(1).max(20).default(3),
    MAX_HISTORY_TURNS: z.coerce.number().int().min(0).max(50).default(6),
    MAX_SESSIONS: z.coerce.number().int().min(1).max(100_000).default(1000),

    MAX_QUERY_LENGTH: z.coerce.number().int().min(1).max(10_000).default(2000),
    MAX_BODY_BYTES: z.coerce.number().int().min(1024).max(10_000_000).default(1_048_576),

    EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(100).default(15_000),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(100).default(60_000),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).default(90_000)
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "is required when LLM_PROVIDER=anthropic"
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

/**
 * Validates environment variables once at startup.
 * Secrets are never given defaults and are never logged.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map(issue => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid configuration: ${details}`);
  }

  return parsed.data;
}
