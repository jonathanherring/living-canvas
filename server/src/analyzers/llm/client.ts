import Anthropic from "@anthropic-ai/sdk";

/** One structured completion. Providers are swappable behind this. */
export interface LlmClient {
  complete(system: string, user: string, schema: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
}

export type LlmFailureReason = "timeout" | "network" | "refusal" | "truncated" | "invalid_json" | "schema" | "error";

/** A failure the fallback analyzer can log by reason (never with the visitor's text). */
export class LlmFailure extends Error {
  constructor(readonly reason: LlmFailureReason, detail?: string) {
    super(detail ? `${reason}: ${detail}` : reason);
  }
}

export class AnthropicLlmClient implements LlmClient {
  private client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly effort: "low" | "medium" | "high" | undefined,
  ) {
    // No SDK retries: the fallback analyzer owns the time budget, and a retry would blow it.
    this.client = new Anthropic({ apiKey, maxRetries: 0 });
  }

  async complete(system: string, user: string, schema: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: 1024, // a few dozen tokens of JSON, plus room for brief thinking on models that always think
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }], // same prompt every call
          messages: [{ role: "user", content: user }],
          output_config: { format: { type: "json_schema", schema }, ...(this.effort ? { effort: this.effort } : {}) },
        },
        { signal },
      );
    } catch (err) {
      if (signal.aborted || err instanceof Anthropic.APIUserAbortError) throw new LlmFailure("timeout");
      if (err instanceof Anthropic.APIConnectionError) throw new LlmFailure("network");
      if (err instanceof Anthropic.APIError) throw new LlmFailure("error", `status ${err.status}`);
      throw new LlmFailure("error");
    }

    if (response.stop_reason === "refusal") throw new LlmFailure("refusal");
    if (response.stop_reason === "max_tokens") throw new LlmFailure("truncated");
    const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
    if (!text) throw new LlmFailure("invalid_json", "no text block");
    try {
      return JSON.parse(text);
    } catch {
      throw new LlmFailure("invalid_json");
    }
  }
}
