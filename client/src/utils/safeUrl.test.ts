import { describe, expect, it } from 'vitest';
import { safeExternalUrl } from './safeUrl';

/**
 * Unit coverage of the render-time link guard (docs/SECURITY.md §9, Phase
 * 13/14). The server already refuses to store an unsafe URL; this is the
 * client's second, independent check at the point of rendering, worth
 * proving on its own terms.
 */

describe('safeExternalUrl', () => {
  it('accepts an https URL, returned normalised', () => {
    expect(safeExternalUrl('https://example.com')).toBe('https://example.com/');
  });

  it('accepts an http URL', () => {
    expect(safeExternalUrl('http://example.com/path')).toBe('http://example.com/path');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com',
  ])('rejects the unsafe scheme: %s', (value) => {
    expect(safeExternalUrl(value)).toBeUndefined();
  });

  it('rejects a value that is not a URL at all', () => {
    expect(safeExternalUrl('not a url')).toBeUndefined();
    expect(safeExternalUrl('just some text')).toBeUndefined();
  });

  it('rejects a protocol-relative value with no scheme to check', () => {
    expect(safeExternalUrl('//evil.example.com')).toBeUndefined();
  });

  it('returns undefined for null, undefined and empty string rather than throwing', () => {
    expect(safeExternalUrl(null)).toBeUndefined();
    expect(safeExternalUrl(undefined)).toBeUndefined();
    expect(safeExternalUrl('')).toBeUndefined();
  });
});
