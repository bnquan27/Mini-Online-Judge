ALTER TABLE users ALTER COLUMN code DROP NOT NULL, ALTER COLUMN status SET DEFAULT 'ACTIVE',
  ALTER COLUMN role SET NOT NULL, ALTER COLUMN status SET NOT NULL,
  ADD CONSTRAINT valid_role CHECK (role IN ('student','instructor')),
  ADD CONSTRAINT student_code CHECK (role <> 'student' OR nullif(trim(code),'') IS NOT NULL),
  ADD UNIQUE (id,role);
-- statement
UPDATE users SET email=lower(trim(email)), code=nullif(trim(code),'');
-- statement
CREATE UNIQUE INDEX users_normal_email ON users(lower(trim(email)));
-- statement
CREATE UNIQUE INDEX users_normal_code ON users(upper(trim(code)));
-- statement
CREATE TABLE classes (
  id serial PRIMARY KEY, code text NOT NULL, name text NOT NULL, description text NOT NULL DEFAULT '', semester text,
  visibility text NOT NULL DEFAULT 'DISCOVERABLE' CHECK (visibility IN ('DISCOVERABLE','INVITE_ONLY')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  owner_id int NOT NULL REFERENCES users, owner_role text GENERATED ALWAYS AS ('instructor'::text) STORED,
  FOREIGN KEY (owner_id,owner_role) REFERENCES users(id,role),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
-- statement
CREATE UNIQUE INDEX classes_code_key ON classes(upper(trim(code)));
-- statement
CREATE FUNCTION keep_class_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN RAISE EXCEPTION 'Cannot transfer class ownership'; END IF;
  RETURN NEW;
END $$;
-- statement
CREATE TRIGGER immutable_class_owner BEFORE UPDATE OF owner_id ON classes FOR EACH ROW EXECUTE FUNCTION keep_class_owner();
-- statement
CREATE TABLE class_members (
  class_id int REFERENCES classes, student_id int REFERENCES users, PRIMARY KEY(class_id,student_id),
  student_role text GENERATED ALWAYS AS ('student'::text) STORED,
  FOREIGN KEY (student_id,student_role) REFERENCES users(id,role),
  status text NOT NULL CHECK (status IN ('REQUESTED','INVITED','ACTIVE','REJECTED','DECLINED','CANCELLED','REMOVED','LEFT')),
  reason text, requested_at timestamptz, invited_at timestamptz, joined_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- statement
INSERT INTO classes(code,name,owner_id) SELECT 'NMLT01','Nhập môn lập trình',id FROM users WHERE role='instructor';
-- statement
INSERT INTO class_members(class_id,student_id,status,reason)
SELECT c.id,u.id,CASE u.status WHEN 'PENDING' THEN 'REQUESTED' WHEN 'LOCKED' THEN 'REMOVED' ELSE u.status END,
  CASE WHEN u.status='REJECTED' THEN u.reason END
FROM users u CROSS JOIN classes c WHERE u.role='student';
-- statement
UPDATE users SET status='ACTIVE' WHERE role='student' AND status IN ('PENDING','REJECTED');
-- statement
ALTER TABLE users ADD CONSTRAINT account_status CHECK(status IN ('ACTIVE','LOCKED'));
-- statement
ALTER TABLE problems ADD COLUMN owner_id int REFERENCES users;
-- statement
UPDATE problems SET owner_id=(SELECT owner_id FROM classes);
-- statement
ALTER TABLE problems ALTER COLUMN owner_id SET NOT NULL;
-- statement
ALTER TABLE assignments ADD COLUMN class_id int REFERENCES classes;
-- statement
UPDATE assignments SET class_id=(SELECT id FROM classes);
-- statement
ALTER TABLE assignments ALTER COLUMN class_id SET NOT NULL;
-- statement
CREATE INDEX classes_owner ON classes(owner_id,status);
-- statement
CREATE INDEX classes_visibility ON classes(visibility,status);
-- statement
CREATE INDEX member_classes ON class_members(student_id,status);
-- statement
CREATE INDEX class_rosters ON class_members(class_id,status);
-- statement
CREATE INDEX problem_owner ON problems(owner_id);
-- statement
CREATE INDEX assignment_class ON assignments(class_id);
-- statement
CREATE INDEX submission_assignment ON submissions(aid,uid,pid);