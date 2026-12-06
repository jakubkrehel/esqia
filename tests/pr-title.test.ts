import { describe, expect, it } from "vitest";
import { titleProblems } from "../lint/pr-title";

describe("titleProblems", () => {
  it.each([
    "fix(editor): keep curly quotes while editing",
    "feat(web): add the install section",
    "chore: add @interfere/landmines (#15)",
    "refactor: name brand and syntax colours as tokens (#8)",
    "fix(editor): show a not-allowed cursor on disabled actions (#120)",
  ])("accepts %s", (title) => {
    expect(titleProblems(title)).toEqual([]);
  });

  it.each([
    ["Upgrade motion to 15.0.0", "type(scope)"],
    ["feat(Web): add the install section", "type(scope)"],
    ["feat(web):add the install section", "type(scope)"],
    ["update: add the install section", "type(scope)"],
    [
      "feat(editor): implement redo functionality with new toolbar icons",
      "60 characters",
    ],
    ["feat(editor): enhance the toolbar", '"enhance"'],
    ["refactor(web): streamlined the layout", '"streamlined"'],
    ["chore: standardise imports", '"standardise"'],
    ["perf(editor): optimize the outline", '"optimize"'],
    ["refactor(web): rename tokens for consistency", '"for consistency"'],
    ["fix(web): reword the hero for better clarity", '"for better"'],
  ])("rejects %s", (title, reason) => {
    expect(titleProblems(title).join("\n")).toContain(reason);
  });
});
