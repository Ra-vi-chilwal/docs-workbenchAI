import type { GoogleGenAI } from '@google/genai';
import { InvalidModelOutputError, type LLMProvider } from './types';

export class GeminiProvider implements LLMProvider {
  private client?: GoogleGenAI;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async completeJSON(system: string, user: string): Promise<unknown> {
    // Loaded on first use so the SDK (Node 22+) is never imported when the mock provider is in use.
    if (!this.client) {
      const { GoogleGenAI } = await import('@google/genai');
      this.client = new GoogleGenAI({ apiKey: this.apiKey, httpOptions: { timeout: 90_000 } });
    }
    const res = await this.client.models.generateContent({
      model: this.model,
      contents: user,
      config: { systemInstruction: system, responseMimeType: 'application/json', temperature: 0.1 },
    });

    const text = res.text?.trim();
    if (!text) throw new InvalidModelOutputError('the reply was empty');
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new InvalidModelOutputError('the reply was not valid JSON');
    }
  }
}
