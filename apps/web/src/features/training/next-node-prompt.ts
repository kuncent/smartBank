export interface NextNodeCheckInput {
  /** 服务端已办结本节点（一次性提交后即办结） */
  done: boolean;
  /** 随堂检验题数（0 表示本节点无检验题） */
  quizCount: number;
  /** 随堂检验是否已随本次提交一并交卷 */
  quizSubmitted: boolean;
}

/**
 * 底部「下一节点」按钮点击时的校验：
 * 实训表单与随堂检验一次性提交，提交后即办结；未提交时给出待办提示。
 */
export function nextNodeBlockReason(input: NextNodeCheckInput): string | null {
  if (input.done) return null;
  if (input.quizCount > 0 && !input.quizSubmitted) {
    return "进入下一节点前请先完成随堂检验，并与实训表单一起提交。";
  }
  return "请先提交本节点实训表单与随堂检验，提交后即可进入下一节点。";
}

/** 底部状态条上的两项步骤状态（仅展示用）。 */
export function nextNodeStepStatus(input: NextNodeCheckInput): {
  fields: "待提交" | "已提交";
  quiz: "待提交" | "已提交" | "无需检验";
} {
  return {
    fields: input.done ? "已提交" : "待提交",
    quiz: input.quizCount === 0 ? "无需检验" : input.done || input.quizSubmitted ? "已提交" : "待提交",
  };
}
