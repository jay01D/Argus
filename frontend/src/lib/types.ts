export interface RunRow {
  id: string;
  model: string;
  system_prompt: string;
  task: string;
  status: string;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cache_read_tokens: number;
  total_cache_creation_tokens: number;
  total_cost_usd: number;
  error_message: string | null;
  started_at: number | null;
  ended_at: number | null;
  created_at: number;
}

export interface EventRow {
  id: number;
  run_id: string;
  type: string;
  payload_json: string;
  ts: number;
}

export interface McpServerSpec {
  command: string;
  args: string[];
}

export interface StartRunInput {
  task: string;
  model?: string;
  systemPrompt?: string;
  mcpServers?: McpServerSpec[];
}
