import { randomInt } from 'node:crypto';
import nodemailer from 'nodemailer';

export const validEmail = (email) => typeof email === 'string' && email.length <= 254 &&
  /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);

export function configuredMail() {
  const { KYFF_AUTH, KYFF_SMTP_URL, KYFF_FROM, KYFF_ADMIN_EMAIL, KYFF_ADMIN_NUMBER, KYFF_ADMIN_BIRTHDATE } = process.env;
  if (!KYFF_AUTH || KYFF_AUTH === 'demo') return null;
  const privacy = process.env.KYFF_PRIVACY_URL;
  if (privacy && (!URL.canParse(privacy) || new URL(privacy).protocol !== 'https:'))
    throw new Error('Datenschutzinformation: Bitte einen HTTPS-Link angeben.');
  if (KYFF_AUTH !== 'mail' || !KYFF_SMTP_URL?.startsWith('smtps://') || !validEmail(KYFF_FROM) ||
      !validEmail(KYFF_ADMIN_EMAIL) || !/^\d{1,20}$/.test(KYFF_ADMIN_NUMBER ?? '') || !/^\d{4}-\d\d-\d\d$/.test(KYFF_ADMIN_BIRTHDATE ?? '')) {
    throw new Error('Mailbetrieb: SMTP, Absender und Verwaltungskonto vollständig konfigurieren.');
  }
  const transport = nodemailer.createTransport(KYFF_SMTP_URL);
  return {
    admin: { role: 'admin', number: KYFF_ADMIN_NUMBER, name: 'Verwaltung', email: KYFF_ADMIN_EMAIL, birthDate: KYFF_ADMIN_BIRTHDATE },
    send: (to, subject, text) => transport.sendMail({ from: KYFF_FROM, to, subject, text }),
  };
}

export function mailCodes(mail) {
  const pending = new Map();
  return {
    revoke: (number) => pending.delete(number),
    async issue(account) {
      const { number, email } = account;
      const now = Date.now();
      if (pending.get(number)?.sent > now - 60_000) return;
      const code = String(randomInt(100000, 1000000));
      const current = { code, email, sent: now, tries: 0 };
      pending.set(number, current);
      setTimeout(() => {
        if (pending.get(number) === current) pending.delete(number);
      }, 300_000).unref();
      try {
        await mail.send(email, 'Wettkampfportal · Anmeldecode', `Dein Anmeldecode: ${code}. Fünf Minuten gültig.`);
      } catch {
        if (pending.get(number) === current) pending.delete(number);
        console.error('Versand eines Anmeldecodes fehlgeschlagen.');
      }
    },
    verify(account, code) {
      const current = pending.get(account.number);
      if (!current || current.email !== account.email || current.sent + 300_000 < Date.now() || current.tries++ >= 5 || current.code !== code) return false;
      pending.delete(account.number);
      return true;
    },
  };
}

export async function notify(mail, day, action, actor, body) {
  if (!mail) return;
  const messages = {
    '/rule-note': 'Die Wettkampfleitung hat einen Regelnachtrag veröffentlicht. Bitte lies ihn im Portal.',
    '/release': 'Der Startplan wurde freigegeben. Deine persönlichen Dokumente stehen im Portal bereit.',
    '/move': 'Deine Startzeit oder dein Stand wurde geändert. Bitte prüfe deinen Startplan.',
    '/publish': 'Der Veröffentlichungsstatus der Ergebnislisten hat sich geändert.',
    '/registration': body.status === 'submitted' ? 'Deine Meldung ist eingegangen.' : '',
    '/selection': body.status === 'submitted' ? `Deine Meldung für ${body.days.length} Wettkampftag(e) ist eingegangen.` : '',
    '/confirm-ready': 'Dein Verein hat deine Meldung bestätigt.',
    '/review': body.confirm ? 'Dein Verein hat deine Meldung bestätigt.' : body.sendBack ? 'Deine Meldung wurde zur Korrektur zurückgegeben.' : '',
  };
  if (!messages[action]) return;
  for (const member of day.members) {
    if (!member.email) continue;
    if (action === '/rule-note' ? !day.registrations[member.number]?.entries.some((e) => day.ruleNotes.at(-1).affected.includes(e.startNumber))
      : action === '/confirm-ready' ? !body.items.some((item) => item.number === member.number)
      : ['/release', '/publish'].includes(action) ? day.registrations[member.number]?.status !== 'released'
      : member.number !== (['/registration', '/selection'].includes(action) ? actor.number : body.number)) continue;
    try {
      await mail.send(member.email, `Wettkampfportal · ${day.config.event.title}`, messages[action]);
    } catch {
      console.error(`Benachrichtigung fehlgeschlagen: ${day.id} ${action}`);
    }
  }
}
