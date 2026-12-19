import { describe, expect, it } from "vitest";
import type { TrainingModuleKey } from "@smartbank/domain";
import {
  answerKeyOf,
  caseCardsOf,
  customerOf,
  evaluateNode,
  evaluateQuiz,
  initialRuntime,
  listProjects,
  maskReasonText,
  maskTipText,
  materialsOf,
  nodeRolesOf,
  nodeScoreOf,
  publicSpec,
  quizAnswerKeyOf,
  quizOf,
  handoffRequirementOf,
  runCompletion,
} from "./engine";

const MODULES: TrainingModuleKey[] = ["counter", "pay", "credit", "itl"];

describe("错因与填写要点脱敏", () => {
  const leaks: Array<[string, string, string]> = [
    ["【授权柜员号】填写「错值」，应填「000000008」。授权柜员号由营业部指定，本案为 000000008。", "000000008", "授权柜员号"],
    ["【还款日】填写「错值」，应填「每月 10 日」。如「每月 10 日」。", "每月 10 日", "还款日"],
    ["【币种】选择为「美元」，应为「人民币」。本笔为人民币。", "人民币", "币种"],
    ["【是否转让】选择为「否」，应为「是」。按案例约定选择。", "是", "是否转让"],
    ["【金额（大写）】与大写不符：小写金额应写作「1000.00」，你写的是「壹仟元整」。", "壹仟元整", "金额（大写）"],
    ["【证件类型】选择为「护照」，应为「01 营业执照」。以营业执照为主证件。", "01 营业执照", "证件类型"],
    ["【利率】填写「错值」，应填「5 年期以上 LPR」。5 年期以上 LPR。", "5年期以上LPR", "利率"],
  ];

  it("夹带答案的分句整句删除：既不出现应有值，也不留「？」占位符", () => {
    for (const [reason, want, label] of leaks) {
      const masked = maskReasonText(reason, want, label);
      expect(masked, reason).not.toContain("？");
      // 单字答案（是 / 否 / F）会与字段名里的常用字重合，只能对多字答案做包含断言。
      if (want.length >= 2) expect(masked, reason).not.toContain(want);
      expect(masked, reason).toContain(`【${label}】`);
    }
  });

  it("不知道应有值时整条收成通用提示", () => {
    expect(maskReasonText("【还款日】填写「错值」，应填「每月 10 日」。如「每月 10 日」。", undefined, "还款日")).toBe(
      "【还款日】与案例资料不符。",
    );
    expect(maskTipText("如「每月 10 日」。", undefined)).toBe("");
  });

  it("不含答案的填写要点原样保留", () => {
    expect(
      maskReasonText("【交易类型】为必填项，支付结算凭证受理时不得留空。该项应填「转账」，见右栏案例资料。", "转账", "交易类型"),
    ).toBe("【交易类型】为必填项，支付结算凭证受理时不得留空。");
    expect(maskTipText("须与身份证件完全一致，不得使用同音字。", "陈曦")).toBe("须与身份证件完全一致，不得使用同音字。");
  });

  it("填写要点夹带答案时整句删除，删光则不给提示", () => {
    expect(maskTipText("授权柜员号由营业部指定，本案为 000000008。", "000000008")).toBe("");
    expect(maskTipText("按证件记载选择 M 男 / F 女。", "F")).toBe("");
  });

  it("全量扫描：学生端错因与填写要点都不含应有值", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (let index = 0; index < project.nodes.length; index += 1) {
          const spec = publicSpec(moduleKey, project.id, index, 1);
          const wrong: Record<string, string> = {};
          for (const field of spec?.fields ?? []) wrong[field.key] = "错值";
          const result = evaluateNode({
            moduleKey,
            projectId: project.id,
            nodeIndex: index,
            caseNo: 1,
            form: wrong,
            attempts: {},
            hints: {},
            rt: initialRuntime(moduleKey, project.id, 1),
          });
          for (const field of result?.fields ?? []) {
            if (field.ok || !field.want) continue;
            const where = `${moduleKey}/${project.id}/${index}/${field.key}`;
            const masked = maskReasonText(field.reason, field.want, field.label);
            expect(masked.includes("？"), `${where}: ${masked}`).toBe(false);
            // 字段名本身可能含有答案词（如「信用卡失信状态」的答案是「信用卡」），只检查字段名之外的正文。
            const body = masked.replace(`【${field.label}】`, "");
            if (field.want.length >= 2) expect(body.includes(field.want), `${where}: ${masked}`).toBe(false);
            const tip = spec?.fields.find((item) => item.key === field.key)?.tip ?? "";
            const maskedTip = maskTipText(tip, field.want);
            if (maskedTip && field.want.length >= 2) expect(maskedTip.includes(field.want), `${where} 提示: ${maskedTip}`).toBe(false);
          }
        }
      }
    }
  });
});

describe("实训内容引擎契约", () => {
  it("四个模块都有项目，且每个节点都能给出资料与字段", () => {
    for (const moduleKey of MODULES) {
      const projects = listProjects(moduleKey);
      expect(projects.length, moduleKey).toBeGreaterThan(0);
      for (const project of projects) {
        expect(project.nodes.length, `${moduleKey}/${project.id}`).toBeGreaterThan(0);
        for (let index = 0; index < project.nodes.length; index += 1) {
          const spec = publicSpec(moduleKey, project.id, index, 1);
          expect(spec, `${moduleKey}/${project.id}/${index}`).not.toBeNull();
          expect(spec?.name, `${moduleKey}/${project.id}/${index}`).toBeTruthy();
          expect(spec?.fields.length ?? 0, `${moduleKey}/${project.id}/${index}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("空表单永远不能通过节点", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (let index = 0; index < project.nodes.length; index += 1) {
          const result = evaluateNode({
            moduleKey,
            projectId: project.id,
            nodeIndex: index,
            form: {},
            attempts: {},
            hints: {},
            rt: initialRuntime(moduleKey, project.id, 1),
          });
          expect(result?.done, `${moduleKey}/${project.id}/${index} 空表单不应通过`).toBe(false);
        }
      }
    }
  });

  it("标准答案一定能通过判分（含第 2、3 套案例）", () => {
    // 只校验普通栏位：金额大写/分位格的 want 是展示串而不是可提交的值，
    // 账号等栏位的答案由前置节点办结后生成，此刻为空、判分会提示先完成前置节点。
    const simpleTypes = new Set(["text", "select", "num"]);
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (const caseNo of [1, 2, 3] as const) {
          for (let index = 0; index < project.nodes.length; index += 1) {
            const rt = initialRuntime(moduleKey, project.id, caseNo);
            const form = answerKeyOf(moduleKey, project.id, index, caseNo, rt);
            const result = evaluateNode({
              moduleKey,
              projectId: project.id,
              nodeIndex: index,
              form,
              attempts: {},
              hints: {},
              rt,
              caseNo,
            });
            const types = new Map((publicSpec(moduleKey, project.id, index, caseNo)?.fields ?? []).map((field) => [field.key, field.type]));
            const failed =
              result?.fields
                .filter((field) => !field.ok && field.want.trim() !== "" && simpleTypes.has(types.get(field.key) ?? ""))
                .map((field) => field.key) ?? [];
            expect(failed, `${moduleKey}/${project.id}/${index} 套次${caseNo} 标准答案未通过`).toEqual([]);
          }
        }
      }
    }
  });

  it("金额大写与分位格栏位有期望值，且标准答案能通过", () => {
    let checked = 0;
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (let index = 0; index < project.nodes.length; index += 1) {
          const spec = publicSpec(moduleKey, project.id, index, 1);
          const amtKeys = (spec?.fields ?? [])
            .filter((field) => field.type === "amtWords" || field.type === "amtCells")
            .map((field) => field.key);
          if (!amtKeys.length) continue;
          const rt = initialRuntime(moduleKey, project.id, 1);
          const form = answerKeyOf(moduleKey, project.id, index, 1, rt);
          const result = evaluateNode({
            moduleKey,
            projectId: project.id,
            nodeIndex: index,
            form,
            attempts: {},
            hints: {},
            rt,
          });
          for (const field of result?.fields ?? []) {
            if (!amtKeys.includes(field.key)) continue;
            // 前置节点未办结时金额取不到值，本栏位按「先完成前置节点」提示，不参与本条断言。
            if (!field.want.trim() || field.want === "（空）") continue;
            expect(field.ok, `${moduleKey}/${project.id}/${index}/${field.key} 标准答案未通过`).toBe(true);
            checked += 1;
          }
        }
      }
    }
    expect(checked, "四个模块都应存在金额大写/分位格栏位").toBeGreaterThan(0);
  });

  it("60 个项目 × 3 套案例都能按节点顺序走到办结", () => {
    // 逐节点把标准答案判分后的运行期数据带入下一节点，验证跨节点依赖（账号、编号等）完整可传。
    let completed = 0;
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (const caseNo of [1, 2, 3] as const) {
          const rt = initialRuntime(moduleKey, project.id, caseNo);
          for (let index = 0; index < project.nodes.length; index += 1) {
            const form = answerKeyOf(moduleKey, project.id, index, caseNo, rt);
            const result = evaluateNode({
              moduleKey,
              projectId: project.id,
              nodeIndex: index,
              form,
              attempts: {},
              hints: {},
              rt,
              caseNo,
            });
            expect(result?.done, `${moduleKey}/${project.id}/${index} 套次${caseNo} 标准答案未办结`).toBe(true);
            runCompletion(moduleKey, project.id, index, rt, form, caseNo);
            completed += 1;
          }
        }
      }
    }
    expect(completed).toBe(520 * 3);
  });

  it("每个节点的普通栏位都有标准答案，且都有随堂检验题", () => {
    const simpleTypes = new Set(["text", "select", "num"]);
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (const caseNo of [1, 2, 3] as const) {
          const rt = initialRuntime(moduleKey, project.id, caseNo);
          for (let index = 0; index < project.nodes.length; index += 1) {
            const spec = publicSpec(moduleKey, project.id, index, caseNo);
            const form = answerKeyOf(moduleKey, project.id, index, caseNo, rt);
            const label = `${moduleKey}/${project.id}/${index} 套次${caseNo}`;
            for (const field of spec?.fields ?? []) {
              if (!simpleTypes.has(field.type)) continue;
              expect(String(form[field.key] ?? "").trim(), `${label}/${field.key} 缺少标准答案`).not.toBe("");
            }
            expect((quizOf(moduleKey, project.id, index, caseNo) ?? []).length, `${label} 缺少随堂检验题`).toBeGreaterThanOrEqual(2);
            // 账号、编号等答案由前置节点生成，必须按流程推进运行期数据后再检查下一节点。
            runCompletion(moduleKey, project.id, index, rt, form, caseNo);
          }
        }
      }
    }
  });

  it("未填写的栏位不消耗作答次数，误点提交后首次填对仍计满分", () => {
    const moduleKey: TrainingModuleKey = "counter";
    const projectId = 1;
    const rt = initialRuntime(moduleKey, projectId, 1);
    const empty = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form: {}, attempts: {}, hints: {}, rt });
    expect(empty?.done).toBe(false);
    expect(empty?.fields.every((field) => field.attempts === 0)).toBe(true);

    const attempts = Object.fromEntries((empty?.fields ?? []).map((field) => [field.key, field.attempts]));
    const form = answerKeyOf(moduleKey, projectId, 0, 1, rt);
    const first = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form, attempts, hints: {}, rt });
    expect(first?.done).toBe(true);
    expect(first?.fields.every((field) => field.score === 1)).toBe(true);
  });

  it("扣分制：填错一栏扣 1 分（该项得 0），改对后重新提交按当次答对计 1 分", () => {
    const moduleKey: TrainingModuleKey = "counter";
    const projectId = 1;
    const rt = initialRuntime(moduleKey, projectId, 1);
    const answer = answerKeyOf(moduleKey, projectId, 0, 1, rt);
    const withWrong = (key: string) => ({ ...answer, [key]: `${answer[key]}✗` });
    // 找一个确实会被判错的字段，避免碰巧命中宽松校验。
    const wrongKey =
      Object.keys(answer).find((key) => {
        const probe = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form: withWrong(key), attempts: {}, hints: {}, rt });
        return probe?.fields.find((field) => field.key === key)?.ok === false;
      }) ?? Object.keys(answer)[0];

    const first = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form: withWrong(wrongKey), attempts: {}, hints: {}, rt });
    expect(first?.done).toBe(false);
    const wrongs = Object.fromEntries((first?.fields ?? []).map((field) => [field.key, field.attempts]));
    expect(wrongs[wrongKey]).toBe(1);
    expect(Object.entries(wrongs).filter(([key]) => key !== wrongKey).every(([, value]) => value === 0)).toBe(true);
    const firstScores = new Map((first?.fields ?? []).map((field) => [field.key, field.score]));
    expect(firstScores.get(wrongKey)).toBe(0);
    expect([...firstScores.entries()].filter(([key]) => key !== wrongKey).every(([, value]) => value === 1)).toBe(true);
    // 扣分制：节点满分 100 分，填错一处扣 1 分 ⇒ 99 分。
    expect(first?.nodeScore).toBe(99);

    // 第二次全部填对：本次按答对得 1 分，错误次数仍保留在 attempts 里供复盘统计。
    const second = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form: answer, attempts: wrongs, hints: {}, rt });
    expect(second?.done).toBe(true);
    const byKey = new Map((second?.fields ?? []).map((field) => [field.key, field]));
    expect(byKey.get(wrongKey)?.score).toBe(1);
    expect(byKey.get(wrongKey)?.attempts).toBe(1);
    expect([...byKey.values()].every((field) => field.score === 1)).toBe(true);
    expect(second?.nodeScore).toBe(100);
  });

  it("节点得分 = 100 − 答错处 × 1，最低 0 分；随堂检验每题 1 分、答错扣 1 分且重交不再按次数打折", () => {
    expect(nodeScoreOf(4, 4, 5, 5)).toBe(100);
    expect(nodeScoreOf(3, 4, 5, 5)).toBe(99);
    expect(nodeScoreOf(4, 4, 4, 5)).toBe(99);
    expect(nodeScoreOf(3, 4, 4, 5)).toBe(98);
    expect(nodeScoreOf(0, 4, 0, 5)).toBe(91);
    expect(nodeScoreOf(0, 80, 0, 50)).toBe(0);

    const questions = quizOf("counter", 1, 0, 1)!;
    const picks = quizAnswerKeyOf("counter", 1, 0, 1);
    const perfect = evaluateQuiz({ moduleKey: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, picks, attempts: {} })!;
    expect(perfect.score).toBe(questions.length);
    expect(perfect.right).toBe(questions.length);
    expect(perfect.questions.every((question) => question.score === 1)).toBe(true);

    const wrongPicks = { ...picks, "0": (picks["0"] + 1) % questions[0].o.length };
    const wrong = evaluateQuiz({ moduleKey: "counter", projectId: 1, nodeIndex: 0, caseNo: 1, picks: wrongPicks, attempts: {} })!;
    expect(wrong.right).toBe(questions.length - 1);
    expect(wrong.score).toBe(questions.length - 1);
    expect(wrong.questions[0].score).toBe(0);

    // 再次全对：按当次答对得每题 1 分，不因历史作答次数再打折（提示/作答次数只作统计）。
    const retry = evaluateQuiz({
      moduleKey: "counter",
      projectId: 1,
      nodeIndex: 0,
      caseNo: 1,
      picks,
      attempts: { "0": 3, "1": 2 },
    })!;
    expect(retry.score).toBe(questions.length);
    expect(retry.questions.every((question) => question.score === 1)).toBe(true);
  });

  it("使用字段提示不扣分：提示记录保留，但字段与节点得分与未使用提示完全一致", () => {
    const moduleKey: TrainingModuleKey = "counter";
    const projectId = 1;
    const rt = initialRuntime(moduleKey, projectId, 1);
    const answer = answerKeyOf(moduleKey, projectId, 0, 1, rt);
    const plain = evaluateNode({ moduleKey, projectId, nodeIndex: 0, form: answer, attempts: {}, hints: {}, rt });
    const target = plain?.fields.find((field) => field.key in answer && field.score === 1);
    expect(target).toBeTruthy();
    const hinted = evaluateNode({
      moduleKey,
      projectId,
      nodeIndex: 0,
      form: answer,
      attempts: {},
      hints: { [target!.key]: true },
      rt,
    });
    const hintedField = hinted?.fields.find((field) => field.key === target!.key);
    expect(hintedField?.score).toBe(1);
    expect(hintedField?.hinted).toBe(true);
    expect(hinted?.nodeScore).toBe(plain?.nodeScore);
    expect(plain?.nodeScore).toBe(100);
    expect(hinted?.fields.filter((field) => field.key !== target!.key).every((field) => field.score === 1)).toBe(true);
  });

  it("每个节点都有办理岗位，跨岗位节点会要求接力", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        const roles = nodeRolesOf(moduleKey, project.id, 1);
        expect(roles.length, `${moduleKey}/${project.id}`).toBe(project.nodes.length);
        expect(roles.every((role) => role.length > 0), `${moduleKey}/${project.id} 存在没有岗位的节点`).toBe(true);
        expect(handoffRequirementOf(roles, 0).required, `${moduleKey}/${project.id} 首节点不应要求接力`).toBe(false);
        for (let index = 1; index < roles.length; index += 1) {
          const requirement = handoffRequirementOf(roles, index);
          expect(requirement.toRole).toBe(roles[index]);
          expect(requirement.required).toBe(roles[index] !== roles[index - 1]);
        }
      }
    }
  });

  it("客户资料末尾的签署人取本节点客户：不是案例客户就是单据上的挂失人", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        const caseData = (project.case ?? {}) as Record<string, Record<string, unknown> | undefined>;
        // 同一路径跨节点出现不同 Excel 答案时案例值以「A → B」保留两侧，签署人取任一侧都算本节点客户。
        const names = [caseData.cust?.cn ?? caseData.cust?.name, caseData.corp?.name, caseData.corp2?.name]
          .flatMap((value) => String(value ?? "").split("→"))
          .map((value) => value.trim())
          .filter(Boolean);
        for (let index = 0; index < project.nodes.length; index += 1) {
          const nodeName = project.nodes[index][0];
          const materials = materialsOf(moduleKey, project.id, index, initialRuntime(moduleKey, project.id, 1), {}, 1);
          const signer = customerOf(moduleKey, project.id, index, 1, materials);
          const label = `${moduleKey}/${project.id}/${index} ${nodeName}`;
          if (!names.length) {
            expect(signer, `${label} 案例没有客户，不应签客户名`).toBeNull();
            continue;
          }
          // 柜员内部事务（签到、凭证与钱箱、轧账）没有客户，由经办柜员签署。
          if (!signer) continue;
          const reporter = materials
            .flatMap((group) => group.items)
            .find((item) => /挂失人/.test(item.label) && !/证件|号码|类型|电话|地址|时间|原因/.test(item.label))?.value;
          expect(names.includes(signer) || signer === reporter, `${label} 签署人既不是案例客户也不是挂失人：${signer}`).toBe(true);
        }
      }
    }
  });

  it("随堂检验题的正确答案下标都在选项范围内", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        for (let index = 0; index < project.nodes.length; index += 1) {
          const questions = quizOf(moduleKey, project.id, index, 1) ?? [];
          for (const [position, question] of questions.entries()) {
            expect(question.o.length, `${moduleKey}/${project.id}/${index}/${position}`).toBeGreaterThan(1);
            expect(question.a, `${moduleKey}/${project.id}/${index}/${position}`).toBeGreaterThanOrEqual(0);
            expect(question.a, `${moduleKey}/${project.id}/${index}/${position}`).toBeLessThan(question.o.length);
          }
          const key = quizAnswerKeyOf(moduleKey, project.id, index, 1);
          expect(Object.keys(key).length, `${moduleKey}/${project.id}/${index}`).toBe(questions.length);
        }
      }
    }
  });
});

describe("案例情景资料卡（原型口径）", () => {
  /** 资料卡不承载、按原型由规则推算 / 手工书写 / 一致性复核 / 节点语义决定来源的字段类型。 */
  const DERIVED_SOURCE = /系统推算|规则计算|本节点手工书写|一致性复核|节点业务类型|案例资料·凭证号段/;

  /** 原型四套 viewCase 的卡名白名单（含「征信数据 · xxx」这类带子类的卡）。 */
  const ALLOWED_TITLES: Record<TrainingModuleKey, RegExp> = {
    counter: /^(个人客户档案|单位客户档案|客户档案|账户与产品要素|本笔业务要素|凭证 · 柜员与授权|本笔记账数据（系统生成，可直接抄录）)$/,
    pay: /^(个人客户档案|付款人（出票人）单位档案|收款人单位档案|个人账户要素|付款人账户要素|收款人账户要素|票据要素|本笔业务要素|审核 \/ 处理要素|柜员与授权|本笔记账数据（系统生成，可直接抄录）)$/,
    credit: /^(个人客户档案|单位客户档案|财务报表（会计年月份 2026-06）|贷前信息调查要素（26 项）|征信数据 · .+|个人账户与产品要素|公司账户与产品要素|本笔业务要素（贷款 · 合同 · 担保）|调查 · 审核 · 分类要素|柜员与授权|本笔记账数据（系统生成，可直接抄录）)$/,
    itl: /^(客户信息（个人 \/ 公司）|委托单位档案|境外对手方档案|人民币账户要素|外币账户要素|销售合同要素|票据要素|商业单据要素|信用证要素|本笔业务要素|审核 \/ 处理要素|柜员与授权|本笔记账数据（系统生成，可直接抄录）)$/,
  };

  /** 右侧资料卡里能否找到这个取值（原值 / 变更后各取一侧，号段等复合值按包含判断）。 */
  const cardHas = (cards: Array<{ source: string; items: Array<{ label: string; value: string }> }>, want: string) => {
    const target = want.trim();
    if (!target) return false;
    return cards.some((card) =>
      card.items.some((item) => {
        const value = item.value.trim();
        if (value === target) return true;
        if (value.includes("→")) {
          const sides = value.split("→").map((side) => side.trim());
          if (sides.some((side) => side === target)) return true;
        }
        return target.length >= 2 && value.includes(target);
      }),
    );
  };

  it("按原型固定卡片输出：卡名、卡序与柜员授权行都对齐原型，空值不占行", () => {
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        const cards = caseCardsOf(moduleKey, project.id, initialRuntime(moduleKey, project.id, 1), 1);
        for (const card of cards) {
          expect(card.source, `${moduleKey}/${project.id} 资料卡名`).toMatch(ALLOWED_TITLES[moduleKey]);
          expect(card.items.length, `${moduleKey}/${project.id} ${card.source} 不应为空卡`).toBeGreaterThan(0);
          const labels = card.items.map((item) => item.label.trim());
          expect(new Set(labels).size, `${moduleKey}/${project.id} ${card.source} 卡内行名不应重复`).toBe(labels.length);
          for (const item of card.items) {
            expect(item.label.trim(), `${moduleKey}/${project.id} ${card.source} 行名`).toBeTruthy();
            expect(item.value.trim(), `${moduleKey}/${project.id} ${card.source} ${item.label} 不应为空值`).toBeTruthy();
            // 资料卡不出现内部键名或未翻译的英文键（柜员/授权等中文名除外）。
            expect(item.label, `${moduleKey}/${project.id} ${card.source} 行名未翻译`).not.toMatch(/^[A-Za-z_][A-Za-z0-9_.]*$/);
            if (item.changed) expect(item.value).toContain("→");
          }
        }
        const teller = cards.find((card) => /柜员与授权/.test(card.source));
        expect(teller, `${moduleKey}/${project.id} 缺少柜员与授权卡`).toBeTruthy();
        expect(teller?.items.map((item) => item.label)).toEqual(
          expect.arrayContaining(["柜员号", "登录密码", "授权柜员号", "授权密码"]),
        );
      }
    }
  });

  it("柜面资料卡：客户档案按 PK / CK 顺序，账户要素与业务要素分卡，凭证号段挂在柜员与授权卡，值含箭头标「变更」", () => {
    const first = caseCardsOf("counter", 1, initialRuntime("counter", 1, 1), 1);
    expect(first.map((card) => card.source)).toEqual(["个人客户档案", "单位客户档案", "凭证 · 柜员与授权"]);
    expect(first[0].items).toHaveLength(15);
    expect(first[1].items).toHaveLength(18);

    const third = caseCardsOf("counter", 3, initialRuntime("counter", 3, 1), 1);
    expect(third.map((card) => card.source)).toEqual([
      "个人客户档案",
      "账户与产品要素",
      "本笔业务要素",
      "凭证 · 柜员与授权",
    ]);
    const teller = third.find((card) => card.source === "凭证 · 柜员与授权");
    expect(teller?.items.find((item) => item.label === "凭证号段")?.value).toBe("902 一卡通(IC卡)：00002001 – 00002030");
    const changed = third[0].items.find((item) => item.label === "联系电话");
    expect(changed?.value).toContain("→");
    expect(changed?.changed).toBe(true);
  });

  it("原型兜底与同名行：无客户柜面项目输出说明卡；支付 #12 两枚凭证号不同名", () => {
    for (const projectId of [2, 15]) {
      const cards = caseCardsOf("counter", projectId, initialRuntime("counter", projectId, 1), 1);
      expect(cards[0], `counter/${projectId} 首卡`).toEqual({
        source: "客户档案",
        items: [{ label: "提示", value: "本项目无客户，仅柜员钱箱业务。" }],
      });
    }
    const corpOnly = caseCardsOf("counter", 11, initialRuntime("counter", 11, 1), 1);
    expect(corpOnly[0]?.source).toBe("单位客户档案");
    expect(corpOnly.some((card) => card.source === "个人客户档案" || card.source === "客户档案")).toBe(false);
    expect(corpOnly[corpOnly.length - 1]?.source).toBe("凭证 · 柜员与授权");

    const pay12 = caseCardsOf("pay", 12, initialRuntime("pay", 12, 1), 1);
    const biz = pay12.find((card) => card.source === "本笔业务要素");
    expect(biz?.items.find((item) => item.label === "凭证号码")?.value).toBe("01028888");
    expect(biz?.items.find((item) => item.label === "来账凭证号码")?.value).toBe("45880102");
    expect(new Set(biz?.items.map((item) => item.label)).size).toBe(biz?.items.length);
  });

  it("本笔记账数据只显示当前运行态已生成的值：初始只列预置项，办结后带出生成项", () => {
    const rt = initialRuntime("counter", 3, 1);
    const before = caseCardsOf("counter", 3, rt, 1).find((card) => card.source.startsWith("本笔记账数据"));
    expect(before).toBeUndefined();
    rt.customerNo = "1001234853";
    rt.account = "200000123272000";
    const after = caseCardsOf("counter", 3, rt, 1).find((card) => card.source.startsWith("本笔记账数据"));
    expect(after?.items.map((item) => item.label)).toEqual(["客户号", "活期账号"]);
    expect(after?.items.map((item) => item.value)).toEqual(["1001234853", "200000123272000"]);
  });

  it("60 项实训 520 个节点按标准答案逐节点办结，全部通过", () => {
    let projects = 0;
    let nodes = 0;
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        projects += 1;
        const rt = initialRuntime(moduleKey, project.id, 1);
        for (let index = 0; index < project.nodes.length; index += 1) {
          nodes += 1;
          const probe = evaluateNode({
            moduleKey, projectId: project.id, nodeIndex: index, form: {}, attempts: {}, hints: {}, rt, caseNo: 1,
          });
          expect(probe, `${moduleKey}/${project.id}/${index}`).not.toBeNull();
          const form: Record<string, string> = {};
          for (const field of probe!.spec.fields) {
            const want = probe!.fields.find((item) => item.key === field.key)?.want ?? "";
            form[field.key] = field.type === "pwd2" ? (form[field.key.slice(0, -1)] ?? want) : want;
          }
          const graded = evaluateNode({
            moduleKey, projectId: project.id, nodeIndex: index, form, attempts: {}, hints: {}, rt, caseNo: 1,
          });
          expect(graded?.done, `${moduleKey}/${project.id}/${index} ${project.nodes[index][0]}`).toBe(true);
          runCompletion(moduleKey, project.id, index, rt, form, 1);
        }
      }
    }
    expect(projects).toBe(60);
    expect(nodes).toBe(520);
  });

  it("右侧资料卡不缺表单信息：全部字段的答案都能在卡片中找到（系统推算 / 手工书写类除外）", () => {
    const missing: string[] = [];
    for (const moduleKey of MODULES) {
      for (const project of listProjects(moduleKey)) {
        const rt = initialRuntime(moduleKey, project.id, 1);
        for (let index = 0; index < project.nodes.length; index += 1) {
          const probe = evaluateNode({
            moduleKey, projectId: project.id, nodeIndex: index, form: {}, attempts: {}, hints: {}, rt, caseNo: 1,
          })!;
          const cards = caseCardsOf(moduleKey, project.id, rt, 1);
          const form: Record<string, string> = {};
          for (const field of probe.spec.fields) {
            const want = probe.fields.find((item) => item.key === field.key)?.want ?? "";
            form[field.key] = field.type === "pwd2" ? (form[field.key.slice(0, -1)] ?? want) : want;
            if (field.type === "pwd2") continue;
            if (DERIVED_SOURCE.test(field.src ?? "")) continue;
            if (!want.trim() || cardHas(cards, want)) continue;
            missing.push(`${moduleKey}/${project.id}/${index} ${field.label} want=${want} src=${field.src}`);
          }
          runCompletion(moduleKey, project.id, index, rt, form, 1);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
