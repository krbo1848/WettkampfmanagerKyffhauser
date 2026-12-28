import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';

function BirthInput() {
  const [birth, setBirth] = useState('');
  function changeBirth(event) {
    const digits = event.target.value.replace(/\D/g, '').slice(0, 8);
    const formatted = digits.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2}\.\d{2})(\d)/, '$1.$2');
    const iso = formatted.split('.').reverse().join('-');
    const date = new Date(`${iso}T00:00:00Z`);
    event.target.setCustomValidity(digits.length !== 8 || isNaN(date) || date.toISOString().slice(0, 10) !== iso || date > new Date()
      ? 'Bitte gib Tag, Monat und Jahr mit acht Zahlen ein, zum Beispiel 15031951.' : '');
    setBirth(formatted);
  }
  return <label>Geburtsdatum<input name="birthDate" inputMode="numeric" placeholder="TT.MM.JJJJ" value={birth}
    onChange={changeBirth} pattern="[0-9]{2}\.[0-9]{2}\.[0-9]{4}" required />
    <small>Beispiel: 15.03.1951. Die Punkte erscheinen automatisch.</small></label>;
}

function formValues(event) {
  const values = Object.fromEntries(new FormData(event.currentTarget));
  if (values.number) values.number = values.number.trim();
  if (values.birthDate) values.birthDate = values.birthDate.split('.').reverse().join('-');
  return values;
}

const modes = {
  login: { title: 'Anmelden', path: '/account/sign-in' },
  activate: { title: 'Konto aktivieren', path: '/account/activate' },
  recover: { title: 'Passwort vergessen', path: '/account/recover' },
  admin: { title: 'Verwaltungszugang', path: '/login' },
};

export function MailLogin({ submit, busy, clearError, children }) {
  const [mode, setMode] = useState('login');
  const [step, setStep] = useState('details');
  const [identity, setIdentity] = useState({});
  const [notice, setNotice] = useState('');
  const { title, path } = modes[mode];

  function changeMode(next) {
    clearError();
    setMode(next);
    setStep('details');
    setIdentity({});
    setNotice('');
  }

  async function send(event) {
    event.preventDefault();
    const values = formValues(event);
    if (step === 'password' && values.password !== values.repeat) {
      setNotice('Die beiden Passwörter stimmen nicht überein.');
      return;
    }
    setNotice('');
    const result = await submit(step === 'password' ? '/account/password' : path,
      step === 'password' ? { password: values.password } : { ...identity, ...values });
    if (result?.passwordSaved) {
      changeMode('login');
      setNotice('Dein Passwort wurde gespeichert. Du kannst dich jetzt anmelden.');
    } else if (result?.approvalPending) {
      setStep('pending');
    } else if (result?.setPassword) {
      setStep('password');
    } else if (result?.challenge && step === 'details') {
      const { password, ...details } = values;
      setIdentity(details);
      setStep('code');
    }
  }

  return <section className="panel">
    <div className="section-heading"><h1>{step === 'password' ? 'Passwort setzen' : step === 'code' ? 'Code eingeben' : title}</h1>{children}</div>
    {notice && <p className="notice" role="status">{notice}</p>}
    {step === 'pending' ? <p role="status">Deine E-Mail-Adresse ist bestätigt. Dein Verein muss die Zuordnung noch freigeben.
      Du erhältst danach eine E-Mail. Öffne dann erneut „Konto aktivieren“.</p> :
      <form key={`${mode}:${step}`} onSubmit={send}>
        {step === 'details' && <>
          {mode === 'activate' && <p>Aktiviere dein Konto mit deinen Mitgliedsdaten und deiner persönlichen E-Mail-Adresse.</p>}
          {mode === 'recover' && <p>Gib die E-Mail-Adresse deines Portal-Kontos ein.</p>}
          <div className="fields">
            {['activate', 'admin'].includes(mode) && <>
              <label>Mitgliedsnummer<input name="number" inputMode="numeric" maxLength={20} required /></label>
              <BirthInput />
            </>}
            {mode !== 'admin' && <label>E-Mail-Adresse<input type="email" name="email" required maxLength={254}
              autoComplete={mode === 'login' ? 'username' : 'email'} /></label>}
            {mode === 'login' && <label>Passwort<input type="password" name="password" autoComplete="current-password" maxLength={128} required /></label>}
          </div>
        </>}
        {step === 'code' && <>
          <p>Wenn deine Angaben stimmen, erhältst du eine E-Mail. Gib den Code in diesem Browser ein.
            Falls keine E-Mail ankommt, prüfe den Spamordner und deine Angaben.</p>
          <label>Einmalcode (5 Minuten gültig)<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
            autoComplete="one-time-code" autoFocus required /></label>
        </>}
        {step === 'password' && <div className="fields">
          <label>Neues Passwort<input type="password" name="password" autoComplete="new-password" minLength={15} maxLength={128} required autoFocus />
            <small>Mindestens 15 Zeichen. Ein Passwortmanager oder ein langer Merksatz hilft.</small></label>
          <label>Passwort wiederholen<input type="password" name="repeat" autoComplete="new-password" minLength={15} maxLength={128} required /></label>
        </div>}
        <button className="button" disabled={busy}>{busy ? 'Bitte warten …' :
          step === 'password' ? 'Passwort speichern' : step === 'code' ? 'Code bestätigen' :
            mode === 'login' ? 'Anmelden' : 'Code anfordern'} <ArrowRight size={17} /></button>
      </form>}
    <div className="import-form spaced">
      {step === 'details' && mode === 'login' ? Object.entries(modes).filter(([id]) => id !== 'login')
        .map(([id, item]) => <button key={id} type="button" className="text-button" disabled={busy} onClick={() => changeMode(id)}>{item.title}</button>) :
        <>
          {step === 'code' && <button type="button" className="text-button" disabled={busy} onClick={() => changeMode(mode)}>
            Zurück zu meinen Angaben
          </button>}
          <button type="button" className="text-button" disabled={busy} onClick={() => changeMode('login')}>Zur Anmeldung</button>
        </>}
    </div>
    <a href="/hilfe/#anmeldung" target="_blank" rel="noopener">Hilfe zur Anmeldung und Handbuch</a>
  </section>;
}

export default function Login({ onLogin, demoLogins, busy, children }) {
  const groups = [
    { title: 'Mitglieder', accounts: demoLogins?.filter(({ role }) => role === 'member') },
    { title: 'Organisation und Wettkampftag', accounts: demoLogins?.filter(({ role }) => role !== 'member') },
  ];
  return <section className="panel">
    <div className="section-heading"><h1>Anmelden</h1>{children}</div>
    {demoLogins?.length > 0 && <section className="demo-logins" aria-labelledby="demo-login-heading">
      <h2 id="demo-login-heading">Testzugänge</h2>
      <p>Wähle ein Konto aus. Du bist sofort angemeldet.</p>
      {groups.filter(({ accounts }) => accounts.length).map(({ title, accounts }) => <div key={title}>
        <h3>{title}</h3>
        <div className="demo-login-grid">
          {accounts.map(({ number, birthDate, name }) => <button key={number} type="button" className="secondary" disabled={busy}
            onClick={() => onLogin({ number, birthDate })}>{name} · {number}</button>)}
        </div>
      </div>)}
    </section>}
    {busy && <p className="busy" role="status">Anmeldung läuft …</p>}
    <form onSubmit={(event) => { event.preventDefault(); onLogin(formValues(event)); }}>
      <p>Gib deine Mitgliedsnummer und dein Geburtsdatum ein.</p>
      <div className="fields">
        <label>Mitgliedsnummer<input name="number" inputMode="numeric" autoComplete="username" required /></label>
        <BirthInput />
      </div>
      <button className="button" disabled={busy}>Anmelden <ArrowRight size={17} /></button>
    </form>
    <p className="spaced"><a href="/hilfe/#anmeldung" target="_blank" rel="noopener">Hilfe zur Anmeldung und Handbuch</a></p>
  </section>;
}
