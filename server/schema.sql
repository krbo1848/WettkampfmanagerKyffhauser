CREATE TABLE IF NOT EXISTS portal_meta (id integer PRIMARY KEY CHECK(id=1), data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS clubs (name text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS members (
  number text PRIMARY KEY, club text NOT NULL REFERENCES clubs DEFERRABLE INITIALLY DEFERRED, pos integer NOT NULL, data jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS member_roles (
  member text REFERENCES members, role text, pos integer NOT NULL, PRIMARY KEY(member,role)
);
CREATE TABLE IF NOT EXISTS championships (id text PRIMARY KEY);
ALTER TABLE championships ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS kind text, ADD COLUMN IF NOT EXISTS year integer,
  ADD COLUMN IF NOT EXISTS pos integer;
CREATE TABLE IF NOT EXISTS venues (place text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS event_days (
  id text PRIMARY KEY, championship text NOT NULL REFERENCES championships DEFERRABLE INITIALLY DEFERRED, place text NOT NULL REFERENCES venues DEFERRABLE INITIALLY DEFERRED,
  scheduled date NOT NULL, title text NOT NULL, pos integer NOT NULL, data jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS announcements (event text PRIMARY KEY REFERENCES event_days ON DELETE CASCADE, pdf bytea NOT NULL);
CREATE TABLE IF NOT EXISTS disciplines (
  event text REFERENCES event_days, id text, pos integer NOT NULL, data jsonb NOT NULL, PRIMARY KEY(event,id)
);
CREATE TABLE IF NOT EXISTS scoring_classes (
  event text, discipline text, pos integer, data jsonb NOT NULL, PRIMARY KEY(event,discipline,pos),
  FOREIGN KEY(event,discipline) REFERENCES disciplines
);
CREATE TABLE IF NOT EXISTS slots (
  event text, id text, discipline text NOT NULL, minutes integer NOT NULL, pos integer NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY(event,id), FOREIGN KEY(event,discipline) REFERENCES disciplines
);
CREATE TABLE IF NOT EXISTS registrations (
  event text REFERENCES event_days, member text REFERENCES members, status text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(event,member)
);
CREATE TABLE IF NOT EXISTS starts (
  number text PRIMARY KEY, event text NOT NULL, member text NOT NULL, slot text NOT NULL, lane integer NOT NULL,
  pos integer NOT NULL, data jsonb NOT NULL, UNIQUE(event,member,slot),
  FOREIGN KEY(event,member) REFERENCES registrations, FOREIGN KEY(event,slot) REFERENCES slots
);
CREATE TABLE IF NOT EXISTS controls (start_number text PRIMARY KEY REFERENCES starts, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS results (start_number text PRIMARY KEY REFERENCES starts, revision integer NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS score_series (
  start_number text REFERENCES results, pos integer, tenths integer NOT NULL, PRIMARY KEY(start_number,pos)
);
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_attribute WHERE attrelid='score_series'::regclass AND attname='score' AND NOT attisdropped) THEN
    IF EXISTS (SELECT FROM score_series WHERE score*10 <> trunc(score*10)) THEN
      RAISE EXCEPTION 'Serien mit mehr als einer Nachkommastelle prüfen';
    END IF;
    ALTER TABLE score_series ALTER COLUMN score TYPE integer USING (score*10)::integer;
    ALTER TABLE score_series RENAME COLUMN score TO tenths;
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS invoices (
  event text, member text, number text UNIQUE NOT NULL, data jsonb NOT NULL,
  PRIMARY KEY(event,member), FOREIGN KEY(event,member) REFERENCES registrations
);
CREATE TABLE IF NOT EXISTS qualifications (
  event text REFERENCES event_days, member text REFERENCES members, data jsonb NOT NULL, PRIMARY KEY(event,member)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, data jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_by_start ON audit_log ((data->>'startNumber'));
