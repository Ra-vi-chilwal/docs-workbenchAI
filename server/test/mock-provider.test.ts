import { describe, expect, it } from 'vitest';
import { extractFacts, MockProvider, normaliseValue, parseDate, parseInr } from '../src/analyses/llm/mock';
import { mapUserPrompt, reduceUserPrompt } from '../src/analyses/prompts';
import { MapOutputSchema, ReduceOutputSchema } from '../src/analyses/schemas';

const facts = (text: string) => extractFacts(text).map(({ key, value }) => [key, value]);

describe('parseDate', () => {
  it.each([
    ['14/08/1990', '1990-08-14'],
    ['14-08-90', '1990-08-14'],
    ['01.04.24', '2024-04-01'],
    ['2024-04-01', '2024-04-01'],
    ['14th August 1990', '1990-08-14'],
    ['Aug 14, 1990', '1990-08-14'],
  ])('%s -> %s', (raw, iso) => expect(parseDate(raw)).toBe(iso));

  it('rejects impossible dates', () => {
    expect(parseDate('31/13/2020')).toBeNull();
    expect(parseDate('not a date')).toBeNull();
  });
});

describe('parseInr', () => {
  it.each([
    ['₹1,20,000/-', 120000],
    ['Rs. 1200.50', 1200.5],
    ['INR 5000', 5000],
  ])('%s -> %d', (raw, n) => expect(parseInr(raw)).toBe(n));
});

describe('normaliseValue', () => {
  it('ignores honorifics, case and punctuation in names', () => {
    expect(normaliseValue('Name', 'Mr. RAVI Kumar-Sharma')).toBe(normaliseValue('Name', 'ravi kumar sharma'));
  });
  it('compares dates and amounts by value, not format', () => {
    expect(normaliseValue('Date of Birth', '14/08/1990')).toBe(normaliseValue('Date of Birth', '14 Aug 1990'));
    expect(normaliseValue('Monthly Rent', 'Rs. 25,000')).toBe(normaliseValue('Monthly Rent', '₹25000/-'));
  });
  it('ignores separators in licence numbers', () => {
    expect(normaliseValue('Licence Number', 'KA01 2015-0012345')).toBe('KA0120150012345');
  });
});

describe('extractFacts', () => {
  it('reads labelled fields', () => {
    const text = [
      'DRIVING LICENCE',
      'Name: Ravi Kumar Sharma',
      'D.O.B - 14/08/1990',
      'Address: 12, MG Road, Bengaluru 560001',
      'Licence No.: KA01 20150012345',
      'Valid Till: 09/02/2035',
    ].join('\n');
    expect(facts(text)).toEqual([
      ['Name', 'Ravi Kumar Sharma'],
      ['Date of Birth', '14/08/1990'],
      ['Address', '12, MG Road, Bengaluru 560001'],
      ['Licence Number', 'KA01 20150012345'],
      ['Expiry Date', '09/02/2035'],
    ]);
  });

  it('reads CSV rows produced by the CSV extractor', () => {
    const text = 'Row 1: Tenant Name: Mr. Ravi K Sharma; Monthly Rent: Rs. 25000; Agreement Date: 01-04-2024';
    expect(facts(text)).toEqual([
      ['Name', 'Mr. Ravi K Sharma'],
      ['Monthly Rent', 'Rs. 25000'],
      ['Agreement Date', '01-04-2024'],
    ]);
  });

  it('finds unlabelled names, amounts, dates, PIN-code addresses and licence numbers in prose', () => {
    const text =
      'This agreement is made on 5th March 2024 between Shri Anil Mehta and Smt. Priya Nair.\n' +
      'Flat 3B, Lake View Apartments, Pune 411001\n' +
      'A deposit of ₹1,50,000/- is payable. Licence MH12 20190045678 was shown.';
    expect(facts(text)).toEqual([
      ['Licence Number', 'MH12 20190045678'],
      ['Name', 'Anil Mehta'],
      ['Name', 'Priya Nair'],
      ['Address', 'Flat 3B, Lake View Apartments, Pune 411001'],
      ['Amount', '₹1,50,000/-'],
      ['Date', '5th March 2024'],
    ]);
  });

  it('keeps an excerpt that contains the value', () => {
    for (const kv of extractFacts('Some intro.\nDate of Birth: 01/01/1980\n')) expect(kv.excerpt).toContain(kv.value);
  });
});

describe('MockProvider', () => {
  const llm = new MockProvider();
  const docA = { id: 'a', name: 'licence.txt', text: 'Name: Ravi Sharma\nDate of Birth: 14/08/1990', truncated: false };
  const docB = { id: 'b', name: 'payslip.txt', text: 'Employee Name: Mr. Ravi Sharma\nDOB: 14/08/1991', truncated: false };

  it('is deterministic and returns schema-valid output for both steps', async () => {
    const mapA = MapOutputSchema.parse(await llm.completeJSON('', mapUserPrompt('Compare identity', docA)));
    expect(await llm.completeJSON('', mapUserPrompt('Compare identity', docA))).toEqual(mapA);
    const mapB = MapOutputSchema.parse(await llm.completeJSON('', mapUserPrompt('Compare identity', docB)));

    const reduced = ReduceOutputSchema.parse(
      await llm.completeJSON(
        '',
        reduceUserPrompt('Compare identity', [
          { documentId: 'a', documentName: 'licence.txt', ...mapA },
          { documentId: 'b', documentName: 'payslip.txt', ...mapB },
        ]),
      ),
    );
    // Same name with an honorific is not a discrepancy; a different birth date is.
    expect(reduced.discrepancies.map((d) => d.title)).toEqual(['Date of Birth differs across documents']);
    expect(reduced.discrepancies[0]).toMatchObject({ kind: 'extracted_fact', severity: 'high' });
  });
});
