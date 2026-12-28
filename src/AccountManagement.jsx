import React from 'react';

export default function AccountManagement({ demo, command }) {
  const admin = demo.session.role === 'admin';
  return <>
    <section className="panel spaced" aria-labelledby="account-approvals">
      <h2 id="account-approvals">Kontoaktivierungen{demo.activations.length ? ` (${demo.activations.length})` : ''}</h2>
      <p>Gib die Adresse erst frei, wenn du über einen dir bekannten Kontakt bestätigt hast, dass sie zum Mitglied gehört.</p>
      {!demo.activations.length && <p>Keine offenen Kontoaktivierungen.</p>}
      {demo.activations.map(({ id, name, number, club, email }) => <article key={id} className="issue-entry">
        <strong>{name} · {number}</strong>
        <p>{club} · {email}</p>
        <div className="import-form">
          <button type="button" className="button" onClick={() => command('/account/approval', { id, number, action: 'approve' })}>
            Adresse freigeben
          </button>
          <button type="button" className="secondary" onClick={() => command('/account/approval', { id, number, action: 'reject' })}>
            Ablehnen
          </button>
        </div>
      </article>)}
    </section>
    {admin && <section className="panel spaced" aria-labelledby="mail-outbox">
      <h2 id="mail-outbox">E-Mail-Ausgang</h2>
      <p>Hier stehen bis zu 100 ausstehende Nachrichten. Nach dem Versand verschwinden sie aus der Liste.</p>
      {!demo.outgoingMail.length && <p>Keine ausstehenden E-Mails.</p>}
      {demo.outgoingMail.map(({ id, to, subject, at, failed }) => <article key={id} className="issue-entry">
        <strong>{subject}</strong>
        <p>{to} · {new Date(at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' })} · {failed ? 'Versand fehlgeschlagen' : 'Versand ausstehend'}</p>
        {failed && <button type="button" className="secondary" onClick={() => command('/mail/retry', { id })}>Versand erneut versuchen</button>}
      </article>)}
    </section>}
  </>;
}
