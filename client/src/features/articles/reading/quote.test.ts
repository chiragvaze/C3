import { afterEach, describe, expect, it } from 'vitest';
import { clipQuote, fragmentFor, quoteLink, selectionWithin } from './quote';

describe('fragmentFor', () => {
  it('uses the whole passage when it is short', () => {
    expect(fragmentFor('one owner, many readers')).toBe('one%20owner%2C%20many%20readers');
  });

  it('uses the first and last four words of a long passage', () => {
    expect(fragmentFor('a b c d e f g h i j')).toBe('a%20b%20c%20d,g%20h%20i%20j');
  });

  it('encodes the characters that are syntax in a text fragment', () => {
    expect(fragmentFor('read-only, here & there')).toBe('read%2Donly%2C%20here%20%26%20there');
  });
});

describe('clipQuote', () => {
  it('leaves short quotes alone and clips long ones with an ellipsis', () => {
    expect(clipQuote('short')).toBe('short');
    const clipped = clipQuote('x'.repeat(400));
    expect(clipped).toHaveLength(280);
    expect(clipped.endsWith('…')).toBe(true);
  });
});

describe('quoteLink', () => {
  it('replaces any existing hash with the text fragment', () => {
    expect(quoteLink('https://c3.test/articles/a#discussion', 'one owner only here')).toBe(
      'https://c3.test/articles/a#:~:text=one%20owner%20only%20here',
    );
  });
});

describe('selectionWithin', () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
  });

  function setup() {
    document.body.innerHTML =
      '<p id="outside">Text outside the article body entirely.</p>' +
      '<div id="body"><p id="inside">Every value has exactly one owner in Rust.</p></div>';
    return document.getElementById('body');
  }

  function select(id: string) {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById(id) as Node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection;
  }

  it('returns the selected passage when it lies inside the body', () => {
    const body = setup();
    expect(selectionWithin(body, select('inside'))?.text).toBe(
      'Every value has exactly one owner in Rust.',
    );
  });

  it('ignores selections outside the body, collapsed ones, and fragments', () => {
    const body = setup();
    expect(selectionWithin(body, select('outside'))).toBeNull();

    const selection = select('inside');
    selection?.collapseToStart();
    expect(selectionWithin(body, selection)).toBeNull();

    document.getElementById('inside')!.textContent = 'too short';
    expect(selectionWithin(body, select('inside'))).toBeNull();
  });
});
