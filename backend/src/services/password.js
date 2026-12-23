import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export const PASSWORD_HASH_PATTERN = /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/;

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 1024 || /[\r\n]/.test(password)) {
    throw new Error('Use a password of at least 12 characters and at most 1024 bytes.');
  }
  const salt = randomBytes(16).toString('hex');
  const digest = await derive(password, salt, 64);
  return `scrypt$${salt}$${digest.toString('hex')}`;
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || Buffer.byteLength(password) > 1024 || !PASSWORD_HASH_PATTERN.test(encodedHash)) return false;
  const [, salt, digest] = encodedHash.split('$');
  const actual = await derive(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(digest, 'hex'));
}
