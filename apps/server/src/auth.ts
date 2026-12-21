import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 32, PARAMS);
  return `scrypt$${PARAMS.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !n || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(pw, Buffer.from(saltB64, 'base64'), expected.length, { ...PARAMS, N: Number(n) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export class Tokens {
  private key: Uint8Array;
  constructor(secret: string, private ttl = '30d') {
    this.key = new TextEncoder().encode(secret);
  }
  /** Token terikat sesi perangkat (sid) agar bisa dicabut. */
  sign(userId: string, sid?: string): Promise<string> {
    return new SignJWT(sid ? { sid } : {}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(this.ttl).sign(this.key);
  }
  async verify(token: string): Promise<{ userId: string; sid: string | null; iat: number } | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string') return null;
      return { userId: payload.sub, sid: typeof payload.sid === 'string' ? payload.sid : null, iat: (payload.iat ?? 0) * 1000 };
    } catch {
      return null;
    }
  }
}
