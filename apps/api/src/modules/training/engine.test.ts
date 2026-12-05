import { describe, expect, it } from "vitest";
import type { TrainingModuleKey } from "@smartbank/domain";
import {
  answerKeyOf,
  evaluateNode,
  initialRuntime,
  listProjects,
  nodeRolesOf,
  publicSpec,
  quizAnswerKeyOf,
  quizOf,
  handoffRequirementOf,
} from "./engine";

const MODULES: TrainingModuleKey[] = ["counter", "pay", "credit", "itl"];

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
