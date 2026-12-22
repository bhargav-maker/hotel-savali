import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { RESTAURANT_DEFAULT_COORDS } from '@savali/shared';
import { createApp, type AppInstance, type CreateAppOptions } from '../../src/app.js';
import { decryptText } from '../../src/utils/crypto.js';

export interface TestServerContext {
  appInstance: AppInstance;
  server: http.Server;
  baseUrl: string;
  uploadsDir: string;
  close: () => Promise<void>;
}

export async function startTestServer(
  options: Omit<CreateAppOptions, 'dbPath' | 'uploadsDir'> & {
    dbPath?: string;
  } = {},
): Promise<TestServerContext> {
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'savali-test-uploads-'));
  const appInstance = createApp({
    dbPath: options.dbPath ?? ':memory:',
    uploadsDir,
    seedOnInit: options.seedOnInit ?? true,
    envOverrides: {
      NODE_ENV: 'test',
      ...options.envOverrides,
    },
  });

  const server = http.createServer(appInstance.app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const close = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    appInstance.close();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  };

  return {
    appInstance,
    server,
    baseUrl,
    uploadsDir,
    close,
  };
}

export interface ApiResponse<T = unknown> {
  status: number;
  headers: Headers;
  body: T;
  rawText: string;
}

export async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  routePath: string,
  init: RequestInit & { token?: string; json?: unknown } = {},
): Promise<ApiResponse<T>> {
  const headers = new Headers(init.headers);
  if (init.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.json);
  }

  const res = await fetch(`${baseUrl}${routePath}`, {
    ...init,
    headers,
    body,
  });

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }

  return {
    status: res.status,
    headers: res.headers,
    body: parsed as T,
    rawText,
  };
}

export async function loginManager(
  baseUrl: string,
  email = 'manager@hotelsavali.in',
  password = 'Savali@2026',
): Promise<{ token: string; user: { id: string; email?: string; name: string; role: string } }> {
  const res = await apiJson<{
    token: string;
    user: { id: string; email?: string; name: string; role: string };
  }>(baseUrl, '/api/auth/manager/login', {
    method: 'POST',
    json: { email, password },
  });
  if (res.status !== 200 || !res.body.token) {
    throw new Error(`Manager login failed (${res.status}): ${res.rawText}`);
  }
  return res.body;
}

export async function loginKitchen(
  baseUrl: string,
  pin = '2026',
): Promise<{ token: string; user: { id: string; name: string; role: string } }> {
  const res = await apiJson<{
    token: string;
    user: { id: string; name: string; role: string };
  }>(baseUrl, '/api/auth/kitchen/login', {
    method: 'POST',
    json: { pin },
  });
  if (res.status !== 200 || !res.body.token) {
    throw new Error(`Kitchen login failed (${res.status}): ${res.rawText}`);
  }
  return res.body;
}

export function getTableQrInfoFromDb(
  appInstance: AppInstance,
  tableCode = 'QR-01',
  qrSigningSecret = 'dev-qr-signing-secret-change-in-production',
): {
  tableId: string;
  tableCode: string;
  waiterPin: string;
  qrId: string;
  qrToken: string;
} {
  const row = appInstance.db
    .prepare(
      `SELECT t.id AS table_id, t.table_code, t.waiter_pin, q.id AS qr_id, q.token_ciphertext
       FROM tables t
       JOIN qr_codes q ON q.table_id = t.id AND q.status = 'active'
       WHERE t.table_code = ?
       LIMIT 1`,
    )
    .get(tableCode) as
    | {
        table_id: string;
        table_code: string;
        waiter_pin: string;
        qr_id: string;
        token_ciphertext: string;
      }
    | undefined;

  if (!row) {
    throw new Error(`No active QR found for ${tableCode}`);
  }

  return {
    tableId: row.table_id,
    tableCode: row.table_code,
    waiterPin: row.waiter_pin,
    qrId: row.qr_id,
    qrToken: decryptText(row.token_ciphertext, qrSigningSecret),
  };
}

export async function verifyTableSession(
  baseUrl: string,
  qrToken: string,
  overrides: {
    lat?: number;
    lng?: number;
    accuracyMeters?: number;
    waiterPin?: string;
    turnstileToken?: string;
  } = {},
): Promise<{
  sessionToken: string;
  session: {
    id: string;
    tableId: string;
    tableCode: string;
    tableNumber: number;
    label: string;
    verificationMethod: string;
    expiresAt: string;
  };
  turnstileBypassed?: boolean;
}> {
  const payload =
    overrides.waiterPin !== undefined && overrides.lat === undefined && overrides.lng === undefined
      ? { qrToken, waiterPin: overrides.waiterPin, turnstileToken: overrides.turnstileToken }
      : {
          qrToken,
          lat: overrides.lat ?? RESTAURANT_DEFAULT_COORDS.lat,
          lng: overrides.lng ?? RESTAURANT_DEFAULT_COORDS.lng,
          accuracyMeters: overrides.accuracyMeters ?? 15,
          waiterPin: overrides.waiterPin,
          turnstileToken: overrides.turnstileToken,
        };

  const res = await apiJson<{
    sessionToken: string;
    session: {
      id: string;
      tableId: string;
      tableCode: string;
      tableNumber: number;
      label: string;
      verificationMethod: string;
      expiresAt: string;
    };
    turnstileBypassed?: boolean;
  }>(baseUrl, '/api/sessions/verify', {
    method: 'POST',
    json: payload,
  });

  if (res.status !== 200 || !res.body.sessionToken) {
    throw new Error(`Session verify failed (${res.status}): ${res.rawText}`);
  }
  return res.body;
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

export class SseCollector {
  private readonly controller = new AbortController();
  private readonly events: ParsedSseEvent[] = [];
  private readonly waiters: Array<() => void> = [];
  private readonly readyPromise: Promise<void>;
  private readonly donePromise: Promise<void>;

  constructor(url: string) {
    let resolveReady!: () => void;
    this.readyPromise = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });

    this.donePromise = (async () => {
      try {
        const res = await fetch(url, { signal: this.controller.signal });
        if (!res.ok || !res.body) {
          resolveReady();
          return;
        }
        resolveReady();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let splitIdx = buffer.indexOf('\n\n');
          while (splitIdx !== -1) {
            const rawBlock = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);
            this.parseBlock(rawBlock);
            splitIdx = buffer.indexOf('\n\n');
          }
        }
      } catch {
        resolveReady();
      }
    })();
  }

  private parseBlock(block: string): void {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // Keep raw string
    }

    this.events.push({ event: eventName, data: parsed });
    while (this.waiters.length > 0) {
      const wake = this.waiters.shift();
      wake?.();
    }
  }

  async waitForConnected(timeoutMs = 3000): Promise<void> {
    await this.readyPromise;
    await this.waitForEvent((e) => e.event === 'connected', timeoutMs);
  }

  async waitForEvent(
    predicate: (evt: ParsedSseEvent) => boolean,
    timeoutMs = 3000,
  ): Promise<ParsedSseEvent> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const match = this.events.find(predicate);
      if (match) return match;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for SSE event. Received: ${JSON.stringify(this.events)}`,
        );
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(remaining, 100));
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  getAllEvents(): ParsedSseEvent[] {
    return [...this.events];
  }

  async close(): Promise<void> {
    this.controller.abort();
    await this.donePromise;
  }
}
