import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { sql } from "drizzle-orm";
import Docker from "dockerode";
import { connect } from "../src/server/db";
import { initialProblem } from "../src/shared/model";
import { claim } from "../src/worker/queue";
import { grade } from "../src/worker/runner";

const sum = `package main
import ("fmt"; "syscall")
func main() {
  var limits syscall.Rlimit
  if syscall.Getrlimit(syscall.RLIMIT_NOFILE, &limits) != nil || limits.Cur != 64 || limits.Max != 64 { panic("unexpected runtime limit") }
  var a,b int
  fmt.Scan(&a,&b)
  fmt.Println(a+b)
}`;

test("Go: 100 isolated builds, valid and invalid submissions, RUN and concurrent claims", async ({}, info) => {
  test.skip(process.env.JUDGE_DOCKER_TEST !== "1", "Requires isolated Docker");
  test.setTimeout(900000);
  const { TOOLS_IMAGE, PY_IMAGE } = parseEnv(readFileSync(".env", "utf8"));
  const project = "qa-" + randomUUID();
  const previous = { ...process.env };
  const docker = new Docker();
  const db = await connect(":memory:");
  const results: {
    id: number;
    status: string;
    verdict: string;
    score: number | null;
    attempts: number;
    kind: string;
    language: string;
  }[] = [];
  const snapshot = JSON.stringify({
    ...initialProblem,
    memory: 256,
    tests: [{ sample: true, input: "2 3", expected: "5", weight: 1 }],
  });
  async function enqueue(index: number, python = false) {
    const kind = index >= 40 && index < 60 ? "RUN" : "SUBMIT";
    const source = python
      ? "print(sum(map(int,input().split())))"
      : index >= 60 && index < 70
        ? "package main\nfunc main( {"
        : sum;
    await db.q(sql`insert into submissions(uid,pid,request,kind,language,source,created,late,penalty,maximum,snapshot)
      values(${index >= 90 && index % 2 ? 9001 : 2},1,${randomUUID()},${kind},${python ? "py" : "go"},${source},${Date.now()},false,0,10,${snapshot})`);
    return claim(db.q);
  }
  async function check(job: Awaited<ReturnType<typeof claim>>) {
    await grade(db.q, job);
    const [row] = await db.q<(typeof results)[number]>(
      sql`select id,status,verdict,score,attempts,kind,language from submissions where id=${job.id}`,
    );
    results.push(row);
    const invalid = job.language === "go" && job.source !== sum;
    expect
      .soft(row, `job ${job.id}`)
      .toMatchObject({
        status: "DONE",
        attempts: 1,
        verdict: invalid ? "CE" : "AC",
        score: job.kind === "RUN" ? null : invalid ? 0 : 10,
      });
  }
  try {
    Object.assign(process.env, {
      TOOLS_IMAGE,
      PY_IMAGE,
      JUDGE_PROJECT: project,
      JUDGE_NAMESPACE: project,
    });
    await db.init();
    await db.q(sql`insert into users(id,code,name,email,role,status,hash) values(9001,'K2','QA K2','k2@example.invalid','student','ACTIVE','disabled')`);
    for (let i = 0; i < 90; i++) {
      if (i >= 70) await check(await enqueue(i, true));
      await check(await enqueue(i));
    }
    for (let i = 90; i < 100; i += 2) {
      const jobs = [await enqueue(i), await enqueue(i + 1)];
      await Promise.all(jobs.map(check));
    }
    expect(results.filter((r) => r.language === "go")).toHaveLength(100);
    expect(new Set(results.map((r) => r.id)).size).toBe(120);
    expect(
      await docker.listContainers({
        all: true,
        filters: JSON.stringify({ label: ["oj.project=" + project] }),
      }),
    ).toHaveLength(0);
  } finally {
    for (const key of [
      "TOOLS_IMAGE",
      "PY_IMAGE",
      "JUDGE_PROJECT",
      "JUDGE_NAMESPACE",
    ]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await db.close();
    await info.attach("verdicts", {
      body: JSON.stringify(results),
      contentType: "application/json",
    });
  }
});
