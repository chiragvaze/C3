import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient, ApiRequestError, request } from './apiClient';

/**
 * Unit coverage of the single HTTP entry point every feature module calls
 * through (docs/CODING-RULES.md §5; Phase 14).
 *
 * `fetch` is mocked here deliberately — it is the external boundary. Nothing
 * about response parsing, error normalisation or credential handling is
 * faked; those run for real against a scripted `Response`.
 */

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('request: success path', () => {
  it('returns payload.data on a successful response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(200, { success: true, data: { hello: 'world' } })),
    );

    await expect(request('/whatever')).resolves.toEqual({ hello: 'world' });
  });

  it('always sends credentials: include, so the session cookie travels with every call', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    await request('/anything');

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.credentials).toBe('include');
  });

  it('sends a JSON content-type and body only when a body is provided', async () => {
    // A fresh Response per call — a `Response` body stream can only be read
    // once, and this test deliberately calls `request` twice.
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse(200, { success: true, data: null })));
    vi.stubGlobal('fetch', fetchMock);

    await request('/with-body', { method: 'POST', body: { a: 1 } });
    const [, withBody] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(withBody.body).toBe(JSON.stringify({ a: 1 }));
    expect((withBody.headers as Record<string, string>)['Content-Type']).toBe('application/json');

    fetchMock.mockClear();
    await request('/no-body');
    const [, withoutBody] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(withoutBody.body).toBeUndefined();
    expect(
      (withoutBody.headers as Record<string, string> | undefined)?.['Content-Type'],
    ).toBeUndefined();
  });
});

describe('request: error normalisation', () => {
  it("throws ApiRequestError with the server's code, message and fields on a failure envelope", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(400, {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Fix the form.',
            fields: { title: 'Required.' },
          },
        }),
      ),
    );

    await expect(request('/x')).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'VALIDATION_ERROR',
      message: 'Fix the form.',
      status: 400,
      fields: { title: 'Required.' },
    });
  });

  it('reports a network failure as NETWORK_ERROR with status 0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(request('/unreachable')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: 0,
    });
  });

  it('reports unparseable JSON as INTERNAL_ERROR carrying the real HTTP status', async () => {
    const brokenResponse = new Response('not json', { status: 502 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(brokenResponse));

    await expect(request('/broken')).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      status: 502,
    });
  });

  it('reports a response that is not the documented envelope shape as INTERNAL_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(200, { unexpected: true })));

    await expect(request('/wrong-shape')).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('is a real Error instance usable with instanceof checks', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Gone.' } }),
        ),
    );

    try {
      await request('/missing');
      expect.unreachable('request should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiRequestError);
      expect(error).toBeInstanceOf(Error);
    }
  });
});

describe('apiClient convenience methods', () => {
  it('get() issues a GET with no body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { success: true, data: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.get('/things');
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.method).toBe('GET');
    expect(options.body).toBeUndefined();
  });

  it('post() issues a POST and serialises the body', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(201, { success: true, data: 'created' }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.post('/things', { name: 'new thing' });
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.method).toBe('POST');
    expect(options.body).toBe(JSON.stringify({ name: 'new thing' }));
  });

  it('post() with no body omits the body entirely, for action endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { success: true, data: null }));
    vi.stubGlobal('fetch', fetchMock);

    await apiClient.post('/articles/123/like');
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.body).toBeUndefined();
  });
});
