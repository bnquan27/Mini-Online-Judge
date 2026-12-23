import type { Problem } from "./model";

export type PublicationIssue =
  | {
      field:
        "title" | "slug" | "languages" | "statement" | "classIds" | "tests";
      code:
        | "INVALID_TITLE"
        | "INVALID_SLUG"
        | "MISSING_LANGUAGE"
        | "MISSING_STATEMENT"
        | "MISSING_CLASS"
        | "MISSING_SAMPLE"
        | "MISSING_HIDDEN"
        | "INVALID_WEIGHT";
      message: string;
    }
  | {
      field: "tests";
      code: "MISSING_INPUT" | "MISSING_OUTPUT";
      testIndex: number;
      message: string;
    };

export function publicationIssues(p: Problem): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  if (!p.title.trim() || p.title.trim().length > 180)
    issues.push({
      field: "title",
      code: "INVALID_TITLE",
      message: "Tên đề cần từ 1 đến 180 ký tự.",
    });
  if (!/^[a-z0-9-]{1,80}$/.test(p.slug))
    issues.push({
      field: "slug",
      code: "INVALID_SLUG",
      message:
        "Mã đề cần từ 1 đến 80 ký tự gồm chữ thường không dấu, số hoặc dấu gạch ngang.",
    });
  if (!p.languages.length)
    issues.push({
      field: "languages",
      code: "MISSING_LANGUAGE",
      message: "Chọn ít nhất một ngôn ngữ.",
    });
  if (p.status === "PUBLIC" && !p.classIds?.length)
    issues.push({
      field: "classIds",
      code: "MISSING_CLASS",
      message: "Chọn ít nhất một lớp để công khai đề bài.",
    });
  if (p.status === "DRAFT") return issues;
  if (!p.statement.trim())
    issues.push({
      field: "statement",
      code: "MISSING_STATEMENT",
      message: "Nhập nội dung đề.",
    });
  if (!p.tests.some((t) => t.sample))
    issues.push({
      field: "tests",
      code: "MISSING_SAMPLE",
      message: "Thêm ít nhất một test mẫu.",
    });
  if (!p.tests.some((t) => !t.sample))
    issues.push({
      field: "tests",
      code: "MISSING_HIDDEN",
      message: "Thêm ít nhất một test ẩn.",
    });
  if (!p.tests.some((t) => t.weight > 0))
    issues.push({
      field: "tests",
      code: "INVALID_WEIGHT",
      message: "Cần tổng trọng số dương.",
    });
  p.tests.forEach((t, testIndex) => {
    if (!t.input && !t.emptyInput)
      issues.push({
        field: "tests",
        code: "MISSING_INPUT",
        testIndex,
        message: `Nhập Input test ${testIndex + 1} hoặc xác nhận Input rỗng.`,
      });
    if (!t.expected && !t.emptyOutput)
      issues.push({
        field: "tests",
        code: "MISSING_OUTPUT",
        testIndex,
        message: `Nhập Output test ${testIndex + 1} hoặc xác nhận Output rỗng.`,
      });
  });
  return issues;
}
