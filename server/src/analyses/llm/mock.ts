import type { KeyValue, PerDocumentResult } from '../../../../shared/types';
import { parsePrompt } from '../prompts';
import type { MapOutput, ModelFinding, ReduceOutput } from '../schemas';
import type { LLMProvider } from './types';

/**
 * Deterministic, offline stand-in for an LLM. It reads the real document text out of the prompt,
 * finds names, addresses, dates, INR amounts and licence numbers with regular expressions, and
 * compares them across documents. Same input, same output; no network.
 */
export class MockProvider implements LLMProvider {
  async completeJSON(_system: string, user: string): Promise<unknown> {
    const prompt = parsePrompt(user);
    return prompt.stage === 'map'
      ? mockMap(prompt.documentName, prompt.text)
      : mockReduce(prompt.instruction, prompt.results);
  }
}

// ---------------------------------------------------------------------------
// Value parsing and normalisation
// ---------------------------------------------------------------------------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
const pad = (n: number) => String(n).padStart(2, '0');

function toIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Parses Indian-style (day-first) dates, ISO dates and dates with month names. Returns YYYY-MM-DD. */
export function parseDate(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ');
  let r: RegExpMatchArray | null;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return toIso(+r[1], +r[2], +r[3]);
  if ((r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/))) {
    let y = +r[3];
    if (r[3].length === 2) y += y < 50 ? 2000 : 1900;
    return toIso(y, +r[2], +r[1]);
  }
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  if ((r = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]{3,9})\.?,? (\d{4})$/))) return toIso(+r[3], month(r[2]), +r[1]);
  if ((r = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/))) return toIso(+r[3], month(r[1]), +r[2]);
  return null;
}

/** "₹1,20,000/-", "Rs. 1200.50", "INR 5000" -> 120000, 1200.5, 5000. */
export function parseInr(raw: string): number | null {
  const m = raw.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const HONORIFICS = /\b(?:mr|mrs|ms|miss|dr|shri|smt|sri|kumari|km)\b\.?/gi;
const AMOUNT_KEY = /amount|rent|salary|pay\b|premium|deposit|price|fees?\b|total|balance|emi\b|revenue|turnover/i;

export function normaliseValue(key: string, value: string): string {
  const lower = value.toLowerCase();
  if (key === 'Licence Number') return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/date|birth/i.test(key)) return parseDate(value) ?? lower.trim();
  if (AMOUNT_KEY.test(key)) {
    const n = parseInr(value);
    return n === null ? lower.trim() : n.toFixed(2);
  }
  if (/address/i.test(key)) return lower.replace(/[^a-z0-9]/g, '');
  if (/name/i.test(key)) return lower.replace(HONORIFICS, ' ').replace(/[^a-z]+/g, ' ').trim();
  return lower.replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// MAP: extract facts from one document
// ---------------------------------------------------------------------------

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Maps a "Label: value" label to a canonical key, or null if it is not a field we extract. */
function keyForLabel(label: string, value: string): string | null {
  const l = label.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const roles = 'holder|applicant|employee|tenant|lessee|customer|insured|borrower|policy ?holder|account holder|candidate';
  if (new RegExp(`^(full name|name|name of (the )?(${roles})|(${roles}) s? ?name)$`).test(l)) return 'Name';
  if (/\bname$/.test(l)) return titleCase(l);
  if (/^((permanent|residential|present|current|correspondence) )?address$/.test(l)) return 'Address';
  if (/\baddress\b/.test(l)) return titleCase(l);
  if (/^(date of birth|dob|d o b|birth date)$/.test(l)) return 'Date of Birth';
  if (/^(date of issue|issue date|issued on|doi)$/.test(l)) return 'Issue Date';
  if (/^(valid (till|until|upto|up to|thru)|expiry( date)?|date of expiry|validity)$/.test(l)) return 'Expiry Date';
  if (/^((driving )?licen[cs]e|dl)( no| number| num)?$/.test(l)) return 'Licence Number';
  // One canonical key, so "Annual Revenue" on a form and a "Revenue (INR)" CSV column are compared.
  if (/\b(revenue|turnover)\b/.test(l) && /\d/.test(value)) return 'Revenue';
  if (AMOUNT_KEY.test(l) && /\d/.test(value)) return /^(amount|total|total amount)$/.test(l) ? 'Amount' : titleCase(l);
  if (/\bdate\b/.test(l) && parseDate(value)) return titleCase(l);
  return null;
}

const LABEL_LINE = /^([A-Za-z][A-Za-z .'/#()&]{0,40}?)\s*(?::|\s[-–—]\s)\s*(.+)$/;
const LICENCE_RE = /\b[A-Z]{2}[-\s]?\d{2}[-\s]?(?:19|20)\d{2}[-\s]?\d{7}\b/g;
const INR_RE = /(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d{1,2})?)(?:\s*\/-)?|\b(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees|INR)\b/gi;
const DATE_RE = new RegExp(
  `\\b(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2})|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH},?\\s+\\d{4}|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})\\b`,
  'gi',
);
const NAME_RE = /\b(?:Mr|Mrs|Ms|Miss|Dr|Shri|Smt|Sri|Kumari)\.?\s+((?:[A-Z]\.\s*)*[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,3})/g;
const PIN_RE = /\b[1-9]\d{2}\s?\d{3}\b/;

/** A short excerpt of `segment` around position `at`. */
function excerptOf(segment: string, at = 0): string {
  const s = segment.trim();
  if (s.length <= 200) return s;
  const start = Math.max(0, Math.min(at - 60, s.length - 200));
  return `${start > 0 ? '…' : ''}${s.slice(start, start + 200).trim()}${start + 200 < s.length ? '…' : ''}`;
}

/** Splits text into the lines (and CSV "Row N: a: x; b: y" cells) that facts are read from. */
function segmentsOf(text: string): string[] {
  return text.split('\n').flatMap((line) => {
    const row = line.match(/^Row \d+:\s*(.*)$/);
    return (row ? row[1].split(/;\s+/) : [line]).map((s) => s.trim()).filter(Boolean);
  });
}

export function extractFacts(text: string): KeyValue[] {
  const facts: KeyValue[] = [];
  const seen = new Set<string>();
  const add = (key: string, value: string, excerpt: string) => {
    const v = value.trim().replace(/[;,.]+$/, '');
    const id = `${key}|${normaliseValue(key, v)}`;
    if (!v || seen.has(id)) return;
    seen.add(id);
    facts.push({ key, value: v, excerpt });
  };

  const free: string[] = [];
  for (const seg of segmentsOf(text)) {
    const m = seg.match(LABEL_LINE);
    const key = m && keyForLabel(m[1], m[2]);
    if (m && key) add(key, m[2], excerptOf(seg));
    else free.push(seg);
  }

  const has = (key: string) => facts.some((f) => f.key === key);
  const scan = (re: RegExp, fn: (m: RegExpExecArray, seg: string) => void) => {
    for (const seg of free) for (const m of seg.matchAll(re)) fn(m, seg);
  };

  // Licence numbers first, then blank them out so their digits are not read as dates or amounts.
  scan(LICENCE_RE, (m, seg) => !has('Licence Number') && add('Licence Number', m[0], excerptOf(seg, m.index)));
  for (let i = 0; i < free.length; i++) free[i] = free[i].replace(LICENCE_RE, (s) => ' '.repeat(s.length));

  if (!has('Name')) scan(NAME_RE, (m, seg) => add('Name', m[1], excerptOf(seg, m.index)));
  if (!has('Address')) {
    const seg = free.find((s) => PIN_RE.test(s) && s.includes(',') && s.length < 300);
    if (seg) add('Address', seg.replace(/^address\s*/i, ''), excerptOf(seg));
  }
  const labelledAmounts = new Set(facts.filter((f) => AMOUNT_KEY.test(f.key)).map((f) => normaliseValue('Amount', f.value)));
  scan(INR_RE, (m, seg) => {
    if (!labelledAmounts.has(normaliseValue('Amount', m[0]))) add('Amount', m[0], excerptOf(seg, m.index));
  });
  scan(DATE_RE, (m, seg) => add('Date', m[0], excerptOf(seg, m.index)));

  return facts.slice(0, 40);
}

function mockMap(documentName: string, text: string): MapOutput {
  const keyValues = extractFacts(text);
  const words = text.split(/\s+/).filter(Boolean).length;
  const firstOf = new Map<string, string>();
  for (const kv of keyValues) if (!firstOf.has(kv.key)) firstOf.set(kv.key, kv.value);
  const details = [...firstOf].slice(0, 6).map(([k, v]) => `${k}: ${v}`);
  const summary = details.length
    ? `"${documentName}" (${words} words) states ${details.join('; ')}.`
    : `"${documentName}" (${words} words) contains no names, addresses, dates, INR amounts or licence numbers that could be identified.`;
  return { summary, keyValues };
}

// ---------------------------------------------------------------------------
// REDUCE: compare the per-document results
// ---------------------------------------------------------------------------

const FIELD_ORDER = ['Name', 'Date of Birth', 'Address', 'Licence Number', 'Issue Date', 'Expiry Date', 'Amount', 'Revenue'];
/** Unlabelled dates are too ambiguous (which date?) to report as conflicting or missing. */
const NOT_COMPARED = new Set(['Date']);

function discrepancySeverity(field: string): ModelFinding['severity'] {
  if (['Name', 'Date of Birth', 'Licence Number'].includes(field) || AMOUNT_KEY.test(field)) return 'high';
  if (/address|date/i.test(field)) return 'medium';
  return 'low';
}

const IDENTITY_FIELDS = ['Name', 'Date of Birth', 'Address', 'Licence Number'];
const missingSeverity = (field: string): ModelFinding['severity'] => (IDENTITY_FIELDS.includes(field) ? 'medium' : 'low');

const quote = (names: string[]) => names.map((n) => `"${n}"`).join(', ');

function mockReduce(instruction: string, docs: PerDocumentResult[]): ReduceOutput {
  const fields = [...new Set(docs.flatMap((d) => d.keyValues.map((kv) => kv.key)))].sort((a, b) => {
    const ia = FIELD_ORDER.indexOf(a);
    const ib = FIELD_ORDER.indexOf(b);
    return (ia < 0 ? FIELD_ORDER.length : ia) - (ib < 0 ? FIELD_ORDER.length : ib);
  });
  const primary = (doc: PerDocumentResult, field: string) => doc.keyValues.find((kv) => kv.key === field);

  const comparisonTable: ReduceOutput['comparisonTable'] = [];
  const discrepancies: ModelFinding[] = [];
  const missingInformation: ModelFinding[] = [];

  for (const field of fields) {
    const present = docs.flatMap((doc) => {
      const kv = primary(doc, field);
      return kv ? [{ doc, kv }] : [];
    });
    comparisonTable.push({
      field,
      values: docs.map((doc) => ({ documentId: doc.documentId, value: primary(doc, field)?.value ?? null })),
    });
    if (NOT_COMPARED.has(field) || docs.length < 2) continue;

    const distinct = new Set(present.map(({ kv }) => normaliseValue(field, kv.value)));
    if (distinct.size > 1) {
      discrepancies.push({
        title: `${field} differs across documents`,
        detail: present.map(({ doc, kv }) => `"${doc.documentName}" states "${kv.value}"`).join('; ') + '.',
        kind: 'extracted_fact',
        severity: discrepancySeverity(field),
        sources: present.map(({ doc, kv }) => ({ documentId: doc.documentId, documentName: doc.documentName, excerpt: kv.excerpt })),
      });
    }

    // Report a gap for identity fields, or for any field that at least two documents agree is worth stating.
    const absent = docs.filter((doc) => !primary(doc, field));
    if (absent.length > 0 && present.length > 0 && (IDENTITY_FIELDS.includes(field) || present.length >= 2)) {
      missingInformation.push({
        title: `${field} missing from ${absent.length === 1 ? `"${absent[0].documentName}"` : `${absent.length} documents`}`,
        detail: `${quote(absent.map((d) => d.documentName))} ${absent.length === 1 ? 'does' : 'do'} not state ${field}, although ${quote(present.map(({ doc }) => doc.documentName))} ${present.length === 1 ? 'does' : 'do'}. It may be needed to verify the documents against each other.`,
        kind: 'ai_interpretation',
        severity: missingSeverity(field),
        sources: present.map(({ doc, kv }) => ({ documentId: doc.documentId, documentName: doc.documentName, excerpt: kv.excerpt })),
      });
    }
  }

  const parts = [`Analysed ${docs.length} document${docs.length === 1 ? '' : 's'} for: "${instruction}".`];
  if (docs.length > 1) {
    parts.push(
      discrepancies.length
        ? `Found ${discrepancies.length} discrepanc${discrepancies.length === 1 ? 'y' : 'ies'} (${discrepancies.map((d) => d.title.replace(/ differs.*/, '')).join(', ')}).`
        : 'The values found agree across documents.',
    );
    if (missingInformation.length) parts.push(`${missingInformation.length} field${missingInformation.length === 1 ? ' is' : 's are'} stated in some documents but not others.`);
  }
  parts.push('(Produced by the offline rule-based analyser; set LLM_PROVIDER=gemini for AI analysis.)');

  return { comparisonTable, discrepancies, missingInformation, consolidatedSummary: parts.join(' ') };
}
