import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { StaffRole } from '@savali/shared';

export interface CustomerSessionJwtPayload {
  type: 'customer_session';
  sessionId: string;
  tableId: string;
  qrCodeId: string;
  restaurantId: string;
}

export interface StaffJwtPayload {
  type: 'staff';
  sub: string;
  role: StaffRole;
  name: string;
  email?: string;
}

export type AppJwtPayload = CustomerSessionJwtPayload | StaffJwtPayload;

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = crypto.scryptSync(secret, salt, expectedBuf.length);
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function computeQrHmac(qrId: string, randomPart: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${qrId}.${randomPart}`)
    .digest('base64url');
}

export function generateQrToken(qrId: string, secret: string): string {
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const signature = computeQrHmac(qrId, randomPart, secret);
  return `${qrId}.${randomPart}.${signature}`;
}

export function verifyQrTokenSignature(
  token: string,
  secret: string,
): { qrId: string; randomPart: string } | null {
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  const [qrId, randomPart, sig] = parts;
  if (!qrId || !randomPart || !sig) return null;

  const expectedSig = computeQrHmac(qrId, randomPart, secret);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  return { qrId, randomPart };
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptText(plainText: string, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptText(cipherText: string, secret: string): string {
  const parts = cipherText.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid ciphertext format');
  }
  const [ivHex, tagHex, encryptedHex] = parts;
  const key = deriveAesKey(secret);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function signJwt(
  payload: AppJwtPayload,
  secret: string,
  expiresInSeconds: number,
): string {
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
  });
}

export function verifyJwt<T extends AppJwtPayload>(token: string, secret: string): T | null {
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (typeof decoded !== 'object' || decoded === null) return null;
    return decoded as T;
  } catch {
    return null;
  }
}
