import { randomInt, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { formatDate, formatTime, resolveEntry } from '../src/demo.js';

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
  const transport = nodemailer.createTransport(KYFF_SMTP_URL, {
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  const domain = process.env.KYFF_DOMAIN;
  return {
    admin: { role: 'admin', number: KYFF_ADMIN_NUMBER, name: 'Verwaltung', email: KYFF_ADMIN_EMAIL, birthDate: KYFF_ADMIN_BIRTHDATE },
    publicUrl: domain ? `https://${domain}` : undefined,
    send: (to, subject, text, id) => transport.sendMail({ from: KYFF_FROM, to, subject, text,
      ...(id && { messageId: `<${id}@${KYFF_FROM.split('@')[1]}>` }) }),
  };
}

export function mailCodes(mail) {
  const pending = new Map();
  return {
    revoke(number) {
      for (const [key, request] of pending) if (request.number === number) pending.delete(key);
    },
    async issue(account, browser, purpose = 'Anmeldecode', version) {
      const { number, email } = account;
      const key = `${purpose}:${number}`;
      const now = Date.now();
      if (pending.get(key)?.sent > now - 60_000) return;
      const code = String(randomInt(100000, 1000000));
      const current = { number, code, browser, email, version, sent: now, tries: 0 };
      pending.set(key, current);
      setTimeout(() => {
        if (pending.get(key) === current) pending.delete(key);
      }, 300_000).unref();
      try {
        await mail.send(email, `Wettkampfportal · ${purpose}`, `Dein Code: ${code}. Fünf Minuten gültig.`);
      } catch {
        if (pending.get(key) === current) pending.delete(key);
        console.error('Versand eines Einmalcodes fehlgeschlagen.');
      }
    },
    verify(account, browser, code, purpose = 'Anmeldecode', version) {
      const key = `${purpose}:${account.number}`;
      const current = pending.get(key);
      if (!current?.code || current.browser !== browser || current.email !== account.email ||
          current.version !== version ||
          current.sent + 300_000 <= Date.now() || current.tries++ >= 5 || current.code !== code) return false;
      pending.delete(key);
      return true;
    },
  };
}

export function queueMail(root, mail, member, subject, text, approval) {
  const to = approval?.email ?? member.account?.email;
  if (!to || member.role === 'disabled' || member.membership?.at(-1)?.until) return;
  root.mailQueue ??= [];
  root.mailQueue.push({ id: randomUUID(), number: member.number, to, subject, approval: approval?.id,
    text: mail.publicUrl ? `${text}\n\nZum Wettkampfportal: ${mail.publicUrl}` : text,
    at: Date.now(), attempts: 0 });
}

export function queueNotice(root, mail, day, action, actor, body) {
  if (!mail) return false;
  const planning = {
    move: 'Ein Start wurde umgeplant. Bitte prüfe die Änderung im Portal und verwende die aktuelle Startkarte.',
    cancel: 'Ein Wettkampftag wurde endgültig abgesagt. Infos zu Starts und Gutschriften stehen im Portal.',
    'wait-assigned': 'Ein Wartelistenplatz wurde zugeteilt. Die Meldung geht jetzt in die Vereinsprüfung.',
    'wait-removed': 'Eine Vormerkung auf der Warteliste wurde geschlossen. Bitte prüfe den Stand im Portal.',
  };
  const messages = {
    '/planning-update': planning[body.kind] ?? 'Der Standplan wurde wegen eines Ausfalls geändert. Bitte prüfe im Portal, welche Starts betroffen sind.',
    '/rule-note': 'Die Wettkampfleitung hat einen Regelnachtrag veröffentlicht. Bitte lies ihn im Portal.',
    '/release': 'Der Startplan wurde freigegeben. Deine persönlichen Dokumente stehen im Portal bereit.',
    '/publish': 'Der Veröffentlichungsstatus der Ergebnislisten hat sich geändert.',
    '/qualification-update': body.pending ? 'Ein LM-Nachweis für eine BM-Meldung ist nicht mehr gültig. Bitte prüfe die Anmeldung im Portal.'
      : 'Der LM-Nachweis für die BM-Meldung ist wieder gültig. Der aktuelle Stand steht im Portal.',
    '/registration': body.status === 'submitted' ? 'Deine Meldung ist eingegangen – die Vereinsprüfung ist offen.' : '',
    '/withdraw': 'Du hast deine Meldung zurückgezogen. Die Reservierungen für diesen Tag sind aufgehoben.',
    '/proxy': 'Deine Meldung wurde in Stellvertretung eingereicht – die Vereinsprüfung ist offen.',
    '/selection': action === '/selection' && body.status === 'submitted' ? (body.days.some((day) => day.append === true)
      ? 'Deine Meldung wurde ergänzt. Bestehende Reservierungen bleiben erhalten. Die Vereinsprüfung ist offen.'
      : 'Deine Meldung ist eingegangen – die Vereinsprüfung ist offen.') : '',
    '/confirm-ready': 'Dein Verein hat deine Meldung bestätigt.',
    '/review': body.confirm ? 'Dein Verein hat deine Meldung bestätigt.' : body.sendBack ? 'Deine Meldung wurde zur Korrektur zurückgegeben.' : '',
  };
  if (!messages[action]) return false;
  const before = root.mailQueue?.length ?? 0;
  for (const member of day.members) {
    if (['/qualification-update', '/planning-update'].includes(action) ? false :
      action === '/rule-note' ? !day.registrations[member.number]?.entries.some((e) => day.ruleNotes.at(-1).affected.includes(e.startNumber))
      : action === '/confirm-ready' ? !body.items.some((item) => item.number === member.number)
      : ['/release', '/publish'].includes(action) ? day.registrations[member.number]?.status !== 'released'
      : member.number !== (['/registration', '/selection', '/withdraw'].includes(action) ? actor.number : body.number)) continue;
    const self = action === '/planning-update' && body.number === member.number;
    let text = messages[action];
    if (self && body.kind === 'move') text += `\nBisher: ${body.previous}\nNeu: ${body.next}`;
    if (['/selection', '/registration', '/proxy', '/release'].includes(action)) {
      const days = action === '/selection' ? root.events.filter(({ id }) => body.days.some((item) => item.id === id)) : [day];
      for (const target of days) {
        const event = target.config.event;
        const entries = target.registrations[member.number]?.entries ?? [];
        for (const entry of entries) {
          const { discipline, slot } = resolveEntry(entry, target.config);
          text += `\n– ${formatDate(event.date)} · ${event.place} · ${discipline.name}`;
          if (action === '/release') text += ` · ${formatTime(slot.minutes)} Uhr · Stand ${entry.lane}`;
        }
      }
    }
    queueMail(root, mail, member, `Wettkampfportal · ${day.config.event.title}`, text);
  }
  return (root.mailQueue?.length ?? 0) > before;
}
