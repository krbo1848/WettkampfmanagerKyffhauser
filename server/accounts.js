import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { validEmail } from './mail.js';

const derive = promisify(scrypt);
const work = { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 * 1024 };

export function emailAddress(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return validEmail(email) ? email : '';
}

export const activeAccount = (member) => !!member && member.role !== 'disabled' && !member.membership?.at(-1)?.until;
export const needsMailCode = (member) => member.roles.some((role) => role !== 'member');
export const validPassword = (value) => typeof value === 'string' && value.length >= 15 && value.length <= 128;

export function openActivation(member) {
  const request = member.activation;
  return activeAccount(member) && !member.account && request?.expires > Date.now() &&
    request.club === member.club && request.profileVersion === (member.profileVersion ?? 0) ? request : null;
}

export function accountVersion(member) {
  return JSON.stringify([member.club, member.profileVersion ?? 0, member.account?.revision ?? null]);
}

export async function makePassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64, work);
  return { salt, hash: hash.toString('hex') };
}

export async function matchesPassword(password, account) {
  // Do the same work for an unknown address as for an existing account.
  const actual = await derive(password, account?.salt ?? '0'.repeat(32), 64, work);
  return timingSafeEqual(actual, Buffer.from(account?.hash ?? '0'.repeat(128), 'hex')) && !!account;
}
