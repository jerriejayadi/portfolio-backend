import { BadRequestException } from '@nestjs/common';
import {
  normalizeHandle,
  normalizeLinkedin,
  normalizeWebsite,
} from './socials';

describe('socials normalisers', () => {
  it.each([
    ['@ada', 'ada'],
    ['ada', 'ada'],
    ['https://instagram.com/ada/', 'ada'],
    ['instagram.com/ada?igsh=1', 'ada'],
    ['', null],
    [null, null],
    [undefined, null],
  ])('instagram %p → %p', (input, out) => {
    expect(normalizeHandle(input, 'instagram')).toBe(out);
  });

  it('threads URL with @ → handle', () => {
    expect(normalizeHandle('https://www.threads.net/@ada.l', 'threads')).toBe(
      'ada.l',
    );
  });

  it('x URL with query → handle', () => {
    expect(normalizeHandle('x.com/ada_l?s=20', 'x')).toBe('ada_l');
  });

  it('x handle over 15 chars → 400', () => {
    expect(() => normalizeHandle('a'.repeat(16), 'x')).toThrow(
      new BadRequestException('x is not a valid handle'),
    );
  });

  it('instagram handle with a space → 400', () => {
    expect(() => normalizeHandle('ada l', 'instagram')).toThrow(
      'instagram is not a valid handle',
    );
  });

  it.each([
    ['linkedin.com/in/ada-l/', 'https://www.linkedin.com/in/ada-l'],
    [
      'https://www.linkedin.com/in/ada-l?trk=x',
      'https://www.linkedin.com/in/ada-l',
    ],
    ['  ', null],
  ])('linkedin %p → %p', (input, out) => {
    expect(normalizeLinkedin(input)).toBe(out);
  });

  it('linkedin company page → 400', () => {
    expect(() =>
      normalizeLinkedin('https://linkedin.com/company/acme'),
    ).toThrow('linkedin must be a linkedin.com/in/ profile URL');
  });

  it('linkedin on another host → 400', () => {
    expect(() => normalizeLinkedin('https://evil.com/in/ada')).toThrow(
      'linkedin must be a linkedin.com/in/ profile URL',
    );
  });

  it('website http:// → 400', () => {
    expect(() => normalizeWebsite('http://ada.dev')).toThrow(
      'website must be an https:// URL',
    );
  });

  it('website over 200 chars → 400', () => {
    expect(() =>
      normalizeWebsite(`https://ada.dev/${'a'.repeat(200)}`),
    ).toThrow('website must be an https:// URL');
  });

  it('website keeps a trimmed https URL', () => {
    expect(normalizeWebsite(' https://ada.dev ')).toBe('https://ada.dev');
  });
});
