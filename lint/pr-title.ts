const TYPES = [
  "build",
  "chore",
  "ci",
  "docs",
  "feat",
  "fix",
  "perf",
  "refactor",
  "revert",
  "test",
];
const SHAPE = new RegExp(
  `^(?:${TYPES.join("|")})(?:\\([a-z][a-z0-9-]*\\))?: \\S`
);
const PR_NUMBER = / \(#\d+\)$/;
const FILLER_VERB = /\b(?:enhanc|streamlin|standardi[sz]|optimi[sz])\w*/i;
const JUSTIFYING_CLAUSE = /\bfor (?:improved|better|consistency)\b/i;
const MAX_LENGTH = 60;

export function titleProblems(title: string): string[] {
  const subject = title.replace(PR_NUMBER, "");
  const problems: string[] = [];
  if (!SHAPE.test(subject)) {
    problems.push(
      `Write it as "type(scope): short summary", with the scope optional and the type one of ${TYPES.join(", ")}.`
    );
  }
  if (subject.length > MAX_LENGTH) {
    problems.push(
      `Keep it to ${MAX_LENGTH} characters; this is ${subject.length}.`
    );
  }
  const filler = FILLER_VERB.exec(subject);
  if (filler) {
    problems.push(`Name the outcome instead of "${filler[0]}".`);
  }
  const clause = JUSTIFYING_CLAUSE.exec(subject);
  if (clause) {
    problems.push(`Drop the trailing "${clause[0]}" clause.`);
  }
  return problems;
}

if (import.meta.main) {
  const title = process.env.PR_TITLE ?? "";
  const problems = titleProblems(title);
  for (const problem of problems) {
    console.error(problem);
  }
  process.exitCode = problems.length > 0 ? 1 : 0;
}
