import { z } from "zod";

export const createRunSchema = z.object({
  model: z.string().min(1).default("claude-sonnet-4-6"),
  systemPrompt: z.string().default("You are a helpful assistant."),
  task: z.string().min(1),
  mcpServers: z
    .array(
      z.object({
        command: z.string().min(1),
        args: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});

export type CreateRunBody = z.infer<typeof createRunSchema>;
