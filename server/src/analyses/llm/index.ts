import { GeminiProvider } from './gemini';
import { MockProvider } from './mock';
import type { LLMProvider } from './types';

export * from './types';
export { GeminiProvider, MockProvider };

export interface ProviderConfig {
  llmProvider: string;
  geminiApiKey?: string;
  geminiModel: string;
}

/** Gemini only when explicitly selected AND a key is set; otherwise the offline mock. */
export function createProvider(cfg: ProviderConfig): { provider: LLMProvider; description: string } {
  if (cfg.llmProvider === 'gemini') {
    if (cfg.geminiApiKey) {
      const nodeMajor = Number(process.versions.node.split('.')[0]);
      if (nodeMajor < 22) console.warn(`Warning: @google/genai needs Node 22+, but this is Node ${process.versions.node}.`);
      return { provider: new GeminiProvider(cfg.geminiApiKey, cfg.geminiModel), description: `gemini (${cfg.geminiModel})` };
    }
    console.warn('LLM_PROVIDER=gemini but GEMINI_API_KEY is not set; falling back to the mock provider.');
  }
  return { provider: new MockProvider(), description: 'mock (offline, rule-based)' };
}
