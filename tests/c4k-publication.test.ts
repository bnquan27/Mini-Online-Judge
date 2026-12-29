import { expect, test } from "vitest";
import { initialProblem, type Problem } from "../src/shared/model";
import { publicationIssues } from "../src/shared/publication";

const sample = { input: "4", expected: "8", sample: true, weight: 1 };
const draft: Problem = {
  ...initialProblem,
  title: "Double",
  slug: "double",
  status: "DRAFT",
  statement: "2n",
  tests: [sample],
};
test("a draft can lack hidden tests, publishing points to the only missing condition", () => {
  expect(publicationIssues(draft)).toEqual([]);
  expect(
    publicationIssues({ ...draft, status: "PRIVATE" }).map((i) => i.code),
  ).toEqual(["MISSING_HIDDEN"]);
});
test("empty test data requires confirmation and public problems require a class", () => {
  const hidden = { ...sample, sample: false, input: "", expected: "" };
  const problem: Problem = {
    ...draft,
    status: "PUBLIC",
    tests: [sample, hidden],
  };
  expect(publicationIssues(problem).map((i) => i.code)).toEqual([
    "MISSING_CLASS",
    "MISSING_INPUT",
    "MISSING_OUTPUT",
  ]);
  expect(
    publicationIssues({
      ...problem,
      classIds: [1],
      tests: [sample, { ...hidden, emptyInput: true, emptyOutput: true }],
    }),
  ).toEqual([]);
});
