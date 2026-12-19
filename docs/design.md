# Mini Online Judge: Design Specification

A LeetCode-style practice and grading app for a course project. Students read a problem, write code, run it on samples, submit it, and see a verdict. Instructors create problems with sample and hidden tests and review submissions.

This document covers product design, screens, visual system, and the amendments to the tech-stack plan that the design depends on. Scoring rules, dashboards and deadlines are out of scope for v1.

---

## 1. Design principles

1. **The workspace is the product.** The problem page, editor and result panel must work well before any other screen is polished.
2. **Run is not Submit.** Students need a fast, cheap loop (Run on samples or custom input) separate from a recorded, graded Submit.
3. **A verdict always explains itself.** Every result says what happened, on which case (if visible), and what the student can do next.
4. **Hidden stays hidden.** The UI never receives hidden input, expected output or program output. This is enforced by the API, not by the UI hiding fields.
5. **Quiet chrome, loud verdicts.** The interface is neutral. Color is reserved for verdicts, difficulty and the primary action.
6. **Demo-proof.** No CDN dependencies, no empty dead ends, every state (loading, empty, error, offline worker) has designed copy.

---

## 2. Users and primary flows

| Role | Flow |
| --- | --- |
| Student | Browse problems → open a problem → write code → Run on samples → Submit → read verdict → open past submissions |
| Instructor | Create problem → write statement in Markdown → add sample and hidden tests → publish → view all submissions for a problem |
| Admin (optional, same as instructor in v1) | Manage users, see queue health |

The instructor demo path is the most important one to rehearse: **create problem → add 2 sample + 3 hidden tests → submit a correct, a wrong and a slow solution → see AC, WA, TLE.**

---

## 3. Information architecture

| Route | Screen | Access |
| --- | --- | --- |
| `/login`, `/register` | Auth | Public |
| `/problems` | Problem list | Student, instructor |
| `/problems/:slug` | Problem workspace (description, editor, results) | Student, instructor |
| `/problems/:slug/submissions` | My submissions for this problem | Student, instructor |
| `/submissions` | My submission history | Student, instructor |
| `/submissions/:id` | Submission detail | Owner, instructor |
| `/admin/problems` | Problem management list | Instructor |
| `/admin/problems/new`, `/admin/problems/:id/edit` | Problem editor | Instructor |
| `/admin/problems/:id/submissions` | All submissions for a problem | Instructor |

Top bar on every screen: logo, **Problems**, **Submissions**, **Manage** (instructor only), theme toggle, user menu.

---

## 4. Screens

### 4.1 Problem list (`/problems`)

```
┌──────────────────────────────────────────────────────────────┐
│ Logo   Problems  Submissions  Manage            ☾  [avatar]  │
├──────────────────────────────────────────────────────────────┤
│ [ Search problems…        ]  Difficulty ▾  Status ▾  Tags ▾  │
├──────────────────────────────────────────────────────────────┤
│  ✓  1. Two Sum                    Easy      62%    arrays    │
│  ·  2. Add Two Numbers            Medium    41%    math      │
│  ◐  3. Longest Substring          Medium    34%    strings   │
│  ...                                                         │
│                                         ‹ 1 2 3 ›            │
└──────────────────────────────────────────────────────────────┘
```

- Status icon: solved (check), attempted (half circle), untouched (dot). It is derived from the user's submissions.
- Acceptance rate is computed from all students' submissions. Hide it when a problem has fewer than 5 submissions.
- Rows are links. The whole row is the hit target.
- Empty state: "No problems yet." Instructors see a **Create problem** button; students see "Your instructor hasn't published problems yet."

### 4.2 Problem workspace (`/problems/:slug`)

The core screen. Two resizable panes, side by side on desktop, tabbed on mobile.

```
┌──────────────────────────────────────────────────────────────────────┐
│ Logo   Problems  Submissions                       ☾  [avatar]       │
├───────────────────────────────┬──────────────────────────────────────┤
│ [Description] [Submissions]   │ C++ ▾                  ⚙   ⟲ reset   │
│                               │ ┌──────────────────────────────────┐ │
│ 1. Two Sum        Easy        │ │ #include <bits/stdc++.h>         │ │
│                               │ │ int main() {                     │ │
│ Given an array of integers…   │ │   …                              │ │
│                               │ │ }                                │ │
│ Input                         │ └──────────────────────────────────┘ │
│ Output                        │ ──────── drag to resize ──────────── │
│ Constraints                   │ [Testcase] [Result]                  │
│                               │  Case 1 │ Case 2 │ + Custom          │
│ Example 1                     │  input: 2 7 11 15 / 9                │
│  Input: …  Output: …          │                                      │
│                               │             [ Run ]  [ Submit ]      │
│ Time limit 1s · Memory 256 MB │                                      │
└───────────────────────────────┴──────────────────────────────────────┘
```

**Left pane**
- *Description* tab: title, difficulty chip, tags, rendered Markdown (statement, input/output format, constraints, examples), then limits. Math via KaTeX.
- *Submissions* tab: this user's submissions for this problem (time, language, verdict, runtime). Click opens detail.

**Right pane, editor**
- Monaco Editor, bundled locally. Language switch between C++ and Python. Switching language swaps to that language's saved draft, or the starter template if none.
- Drafts autosave per user, problem and language in `localStorage` (editor drafts only, not application data). **Reset** restores the template after confirmation.
- Settings: font size, theme follows app theme, tab size.

**Right pane, bottom panel**
- *Testcase* tab: the sample cases as selectable chips, plus **+ Custom** for free input. Input is editable.
- *Result* tab: shows the output of the latest Run or Submit (see 4.3).
- The panel is collapsible. Keyboard: `Ctrl/Cmd+'` runs, `Ctrl/Cmd+Enter` submits.

**Buttons**
- **Run**: executes against the selected sample or custom input only. Returns stdout and runtime. Compares with expected output for samples. Not recorded in submission history, but still goes through the worker with a lower queue priority than nothing: v1 uses the same queue with `kind = RUN`.
- **Submit**: runs all tests, records a submission.
- Both buttons disable while a job is in flight and show a spinner with the state ("Queued", "Compiling", "Running test 3 of 8").
- If the user is not logged in they can read problems but Run/Submit prompt login.

### 4.3 Result panel states

| State | Display |
| --- | --- |
| Idle | "Run your code to see output here." |
| Queued | "Waiting for a grader…" with elapsed seconds. After 20 s add "The grader is busy or offline." |
| Compiling / Running | Progress text. Polling backoff 500 ms → 1 s → 2 s. |
| AC | Large "Accepted", "8 / 8 tests passed", runtime and memory. |
| WA | "Wrong answer", "Failed on test 3 of 8". If the failing case is a sample, show input, expected and actual in a three-column diff. If hidden: "This test is hidden." with no data. |
| CE | "Compilation error", compiler output in a monospace block (truncated to 4 KB, with "Show full" disabled in v1). |
| RE | "Runtime error", exit code or signal, stderr tail (sample cases only). |
| TLE | "Time limit exceeded on test N", the limit shown. |
| MLE | Only if the container was OOM-killed: "Memory limit exceeded". |
| OLE (shown as RE or WA, see §9) | "Output limit exceeded". |
| SYSTEM_ERROR | "Grader error. This isn't your code's fault." with a **Resubmit** button. |

Hidden-test rule: the API returns for a hidden test only `{ index, verdict, hidden: true }`. No input, expected output, stdout, stderr or diff.

### 4.4 Submission detail (`/submissions/:id`)

- Header: problem link, verdict badge, language, submitted time, runtime, memory.
- Body: read-only Monaco with the submitted code, **Copy** and **Open in editor** (loads the code into the workspace).
- Per-test list: `#1 AC 12 ms`, `#2 AC 14 ms`, `#3 WA`, … Visible cases expandable; hidden cases show only the verdict.
- Instructors additionally see the submitter's name and may see hidden test details (explicit instructor-only API route).

### 4.5 Problem editor (`/admin/problems/new`)

Three-step layout, one scrolling page with a sticky section nav:

1. **Statement**: title, slug (auto, editable), difficulty, tags, time limit, memory limit, Markdown editor with live preview side by side.
2. **Tests**: table of cases: `#`, input, expected output, **Sample / Hidden** toggle, order. Add case, bulk upload as pairs (`.in`/`.out`), drag to reorder. At least one sample and one hidden test are required to publish.
3. **Starter code**: C++ and Python templates.

Footer: **Save draft**, **Publish**. A **Try it** button opens the workspace for the draft so the instructor can verify the reference solution passes all tests before publishing.

Validation messages say what to fix: "Add at least one hidden test before publishing."

### 4.6 Auth

Single card, email and password, link to switch between login and register. Errors: "Email or password is incorrect." Registration role is always student; instructors are promoted manually (SQL seed or admin screen) in v1.

---

## 5. Visual system

The look follows the familiar judge-site convention: a neutral gray interface, a dark code editor, a single warm accent, and traffic-light verdict colors. It uses its own name, logo and palette, not LeetCode's assets.

### 5.1 Color tokens

Define as CSS variables under Tailwind v4 `@theme`, with a dark override.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#F7F7F8` | `#1A1A1A` | App background |
| `--surface` | `#FFFFFF` | `#262626` | Panes, cards |
| `--surface-raised` | `#F0F0F2` | `#333333` | Hover, selected row, chips |
| `--border` | `#E2E2E6` | `#3E3E3E` | Dividers |
| `--text` | `#1F2328` | `#EDEDED` | Primary text |
| `--text-muted` | `#5F6672` | `#A0A0A0` | Secondary text |
| `--accent` | `#C77700` | `#FFA116` | Primary actions (Submit), links, focus ring |
| `--ac` | `#15803D` | `#2CBB5D` | Accepted, Easy |
| `--wa` | `#B91C1C` | `#EF4743` | Wrong answer, errors, Hard |
| `--warn` | `#B45309` | `#FFC01E` | TLE, MLE, Medium |
| `--info` | `#1D4ED8` | `#5B9DFF` | Running, queued |
| `--neutral` | `#6B7280` | `#8A8A8A` | SYSTEM_ERROR, pending |

Contrast: text on surface at least 4.5:1; verdict badges use tinted background (12% of the color) with the solid color as text, and always include a text label, never color alone.

### 5.2 Verdict mapping

| Verdict | Label | Color |
| --- | --- | --- |
| `PENDING` | Queued | `--info` |
| `RUNNING` | Running | `--info` |
| `AC` | Accepted | `--ac` |
| `WA` | Wrong answer | `--wa` |
| `CE` | Compilation error | `--warn` |
| `RE` | Runtime error | `--wa` |
| `TLE` | Time limit exceeded | `--warn` |
| `MLE` | Memory limit exceeded | `--warn` |
| `SYSTEM_ERROR` | Grader error | `--neutral` |

Difficulty chips: Easy `--ac`, Medium `--warn`, Hard `--wa`.

### 5.3 Typography

- UI and prose: **Inter** (bundled via `@fontsource/inter`), 14 px base, line-height 1.5. Problem statements 15 px, line-height 1.65, max line length about 72 characters.
- Code, samples, verdict numbers: **JetBrains Mono** (bundled via `@fontsource/jetbrains-mono`), 13 px in editor.
- Scale: 12 / 14 / 16 / 20 / 28. Headings weight 600, body 400. Sentence case everywhere; no all-caps labels.

### 5.4 Shape and spacing

- 4 px base grid. Pane padding 16 px; list row height 44 px.
- Radius: 6 px for inputs and buttons, 10 px for panels, full for chips. Not one radius for everything.
- Borders instead of shadows to separate panes. A shadow only on menus and dialogs.
- Split-pane divider: 4 px hit area widened to 12 px, cursor `col-resize`/`row-resize`, keyboard resizable with arrow keys.

### 5.5 Motion

Only motion that answers an action: result panel swapping state, a short check-mark draw on AC, panel collapse. Respect `prefers-reduced-motion` by disabling all of it. No page-load entrance animations.

### 5.6 Components (shadcn/ui base)

`Button` (primary = accent for Submit; secondary for Run), `Tabs`, `Table`, `Badge` (verdict, difficulty), `Select`, `Input`, `Dialog`, `DropdownMenu`, `Tooltip`, `Toast`, `ResizablePanels` (use `react-resizable-panels`), `Skeleton`. Icons from Lucide.

---

## 6. Responsive behavior

| Width | Layout |
| --- | --- |
| ≥ 1024 px | Two-pane workspace with resizable split |
| 768–1023 px | Two panes with a fixed 45/55 split, bottom panel collapsed by default |
| < 768 px | Single column with three tabs: Description, Code, Result. Run/Submit pinned at the bottom. Editing code is supported but the demo target is desktop. |

---

## 7. Accessibility

- All interactive elements keyboard reachable; visible focus ring using `--accent`, 2 px with 2 px offset.
- Verdicts announced via an `aria-live="polite"` region ("Accepted. 8 of 8 tests passed.").
- Monaco accessibility mode toggle in settings; Escape-to-tab-out documented in the editor tooltip.
- Do not use color alone; icons or text accompany every status.
- Minimum touch target 40 px on mobile.

---

## 8. Voice and copy

- Say what happens: "Run", "Submit", "Reset code", "Publish problem".
- Same word for the same action across button, toast and history ("Submit" → "Submitted").
- Errors state cause and fix. Never "Something went wrong" alone.
- Examples: "Couldn't reach the grader. Your code is saved; try Submit again in a moment." / "This test is hidden, so its input and output aren't shown."

---

## 9. Behavior the design depends on (amendments to the tech plan)

These are the changes and additions I recommend to `tech_stack_mini_online_judge.md`.

### 9.1 Data model (minimum)

| Table | Key columns |
| --- | --- |
| `users` | id, email, password_hash (argon2id), role (`student`/`instructor`), created_at |
| `problems` | id, slug, title, statement_md, difficulty, tags, time_limit_ms, memory_limit_mb, status (`draft`/`published`), starter_cpp, starter_py |
| `test_cases` | id, problem_id, position, input, expected_output, is_sample |
| `submissions` | id, user_id, problem_id, language, source, kind (`RUN`/`SUBMIT`), status, verdict, runtime_ms, memory_kb, compile_output, lease_expires_at, attempts, created_at, finished_at |
| `submission_results` | id, submission_id, test_index, verdict, runtime_ms, memory_kb, stdout_tail, stderr_tail |

Index `submissions (status, created_at)` for the queue and `(user_id, problem_id, created_at desc)` for history. `submission_results` stores stdout/stderr only for sample tests; for hidden tests those columns stay null so they cannot leak.

### 9.2 Queue claim

```sql
UPDATE submissions SET status='RUNNING', lease_expires_at = now() + interval '60 seconds', attempts = attempts + 1
WHERE id = (
  SELECT id FROM submissions WHERE status='PENDING'
  ORDER BY (kind='RUN') DESC, created_at
  FOR UPDATE SKIP LOCKED LIMIT 1)
RETURNING *;
```

- `SKIP LOCKED` keeps the design valid if a second worker is added later.
- The worker renews the lease between tests. A reaper step (run on worker start and every 10 s) sets expired `RUNNING` rows to `SYSTEM_ERROR` and force-removes their labelled containers.
- Late writes are guarded with `WHERE status = 'RUNNING' AND id = $1` so a finished row is never overwritten.

### 9.3 Grading speed: one container per submission

Starting one container per test makes an 8-test submission take several seconds. Instead:

1. Create one container per submission (label `oj.submission=<id>`).
2. Compile inside it (C++) into a writable `tmpfs` mounted with `exec`. This replaces the `noexec` pitfall in the current plan: the compile output directory must be executable.
3. Run each test with `docker exec` (or a small in-container runner script) and per-test time limits.
4. Remove the container in a `finally` block.

### 9.4 Verdict rules to define now

- Default checker: compare tokens ignoring trailing whitespace and trailing blank lines. Exact-match is an optional per-problem flag.
- Stop at the first non-AC test in `SUBMIT` mode (LeetCode style) but still list the remaining tests as "Not run".
- `MLE`: detect via `State.OOMKilled` from `container.inspect`. Peak memory from the container's cgroup `memory.peak` gives the displayed number.
- Output limit: cap captured stdout (for example 1 MB). If exceeded, kill the process and report `RE` with message "Output limit exceeded" (v1). Do not add a new verdict.
- Time: measure wall time, enforce CPU time with a limit as well, so sleeping programs also end. Allow a Python multiplier (for example ×3) for starting time.

### 9.5 Sandbox flags (Docker)

`NetworkMode: none`, `ReadonlyRootfs: true`, `CapDrop: ALL`, `SecurityOpt: no-new-privileges`, `PidsLimit`, `Memory` and `MemorySwap` equal, `NanoCpus`, `Ulimits` (nofile, fsize), non-root `User`, small `tmpfs` for `/tmp`. Pin runner images by digest. A worker with Docker access is effectively root on the host: say so in the report and run the demo on a throwaway machine or VM, or use rootless Docker.

### 9.6 API surface

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register`, `/login`, `/logout`, `GET /api/me` | Auth |
| `GET /api/problems`, `GET /api/problems/:slug` | List and detail (samples only, never hidden tests) |
| `POST /api/problems/:slug/run` | Body: language, source, input or sample id. Returns `202 { id }` |
| `POST /api/problems/:slug/submissions` | Returns `202 { id }` |
| `GET /api/submissions/:id` | Status and permitted results |
| `GET /api/problems/:slug/submissions` | Current user's history |
| `POST/PUT /api/admin/problems`, `/api/admin/problems/:id/tests` | Instructor only |

Validate every body with JSON Schema; limit source size (for example 64 KB) and custom input size.

### 9.7 Security details missing from the plan

- Cookie session: `HttpOnly`, `SameSite=Lax`, `Secure` outside localhost, plus an `Origin` check on state-changing requests (CSRF).
- Password hashing with argon2id; login rate limit with `@fastify/rate-limit`.
- Submission rate limit, for example 1 active job per user and 10 per minute.
- Markdown: use `react-markdown` without `rehype-raw`, so problem statements cannot inject HTML. Add `remark-math` and `rehype-katex` for formulas.
- Authorization tests: a student cannot read another student's submission or any hidden test data. Write these as Vitest integration tests.

### 9.8 Extra tests

Add worker fixtures for: infinite loop, fork bomb, memory hog, huge output, compile error, compile bomb (heavy templates), reading stdin when none, and a program that exits non-zero. After each, a normal submission must still grade AC. This extends the "bad submission, next one still graded" check already in the plan.

---

## 10. Suggested build order

1. Schema, migrations, seed (1 instructor, 1 student, 2 problems).
2. Worker: claim, run one C++ test in a container, write verdict. Prove AC/WA/TLE/CE from a script.
3. API: auth, problem read, submit, status polling.
4. Workspace UI: Monaco, Submit, Result panel, polling.
5. Problem list and submission history.
6. Run on samples and custom input.
7. Instructor problem editor and test upload.
8. Python support, resilience tests, Playwright happy path.
9. Dark/light theme, responsive pass, demo script and seed data.

**Cut line if time runs short:** keep steps 1–5 and 7. Custom input, Python, theme toggle and mobile layout can be dropped without breaking the demo.
