export interface LLMProvider {
  /** Sends a system and user prompt and returns the model's reply parsed as JSON. */
  completeJSON(system: string, user: string): Promise<unknown>;
}

/** The model replied, but not with usable JSON. The pipeline retries these; other errors it does not. */
export class InvalidModelOutputError extends Error {}
