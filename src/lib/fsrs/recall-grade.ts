import type { ReviewGrade } from "@/lib/srs";

export function gradeFromRecallMs(params: {
  elapsedMs: number;
  direction?: "jp-to-en" | "en-to-jp";
  usedHint?: boolean;
  disabledGrades?: number[];
}): ReviewGrade {
  if (params.usedHint) return 1;

  const graceMs = params.direction === "en-to-jp" ? 2000 : 0;
  const easyLimitMs = 2500 + graceMs;
  const goodLimitMs = 5000 + graceMs;

  let grade: ReviewGrade;
  if (params.elapsedMs < easyLimitMs) {
    grade = 3;
  } else if (params.elapsedMs <= goodLimitMs) {
    grade = 2;
  } else {
    grade = 1;
  }

  if (params.disabledGrades?.includes(grade)) {
    return 1;
  }
  return grade;
}

export function gradeName(grade: ReviewGrade): "Forgot" | "Hard" | "Good" | "Easy" {
  switch (grade) {
    case 0:
      return "Forgot";
    case 1:
      return "Hard";
    case 2:
      return "Good";
    case 3:
      return "Easy";
  }
}
