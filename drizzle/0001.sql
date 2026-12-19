CREATE TABLE IF NOT EXISTS users (
 id serial PRIMARY KEY, code text UNIQUE NOT NULL, name text NOT NULL, email text UNIQUE NOT NULL,
 hash text NOT NULL, role text DEFAULT 'student', status text DEFAULT 'PENDING', alias_seed uuid NOT NULL DEFAULT gen_random_uuid(), reason text, temporary boolean DEFAULT false
);
CREATE TABLE IF NOT EXISTS sessions (
 token text PRIMARY KEY, uid int REFERENCES users, expires timestamptz DEFAULT now()+interval '7 days'
);
CREATE TABLE IF NOT EXISTS problems(id serial PRIMARY KEY, slug text UNIQUE NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS assignments(id serial PRIMARY KEY, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS submissions (
 id serial PRIMARY KEY, uid int REFERENCES users, pid int REFERENCES problems, aid int REFERENCES assignments,
 request text NOT NULL, kind text NOT NULL, language text NOT NULL, source text NOT NULL,
 created bigint NOT NULL, late boolean NOT NULL, penalty int NOT NULL, maximum float NOT NULL,
 snapshot jsonb NOT NULL, status text DEFAULT 'PENDING', lease timestamptz, attempts int DEFAULT 0,
 progress text, verdict text, score float, output text, results jsonb DEFAULT '[]', finished timestamptz,
 UNIQUE(uid,request)
);
CREATE INDEX IF NOT EXISTS queue ON submissions(status,created);
CREATE INDEX IF NOT EXISTS history ON submissions(uid,pid,created DESC);
CREATE UNIQUE INDEX IF NOT EXISTS active ON submissions(uid) WHERE status IN ('PENDING','RUNNING');