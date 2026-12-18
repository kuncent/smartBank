import { describe, expect, it } from "vitest";
import type { TrainingCatalog } from "@smartbank/domain";
import { simRoles, simulationPoolOf, type PoolProject } from "./use-simulation";

type ModuleKey = "counter" | "pay" | "credit" | "itl";
/** 柜员岗位覆盖 counter / pay / itl 三个模块。 */
const teller = simRoles.find((item) => item.key === "teller")!;

type ProjectFixture = {
  moduleKey: ModuleKey;
  id: number;
  name: string;
  nodeCount: number;
  doneNodes: number;
  score: number;
  visible: boolean;
  operable: boolean;
};

function project(
  moduleKey: ModuleKey,
  id: number,
  doneNodes: number,
  nodeCount: number,
  extra: { visible?: boolean; operable?: boolean } = {},
): ProjectFixture {
  return {
    moduleKey,
    id,
    name: `项目 ${id}`,
    nodeCount,
    doneNodes,
    score: 0,
    visible: extra.visible ?? true,
    operable: extra.operable ?? true,
  };
}

function catalogWith(
  entries: Array<{ moduleKey: ModuleKey; enabled?: boolean; projects: ProjectFixture[] }>,
): TrainingCatalog {
  return {
    modules: entries.map((entry) => ({
      key: entry.moduleKey,
      no: "00",
      name: entry.moduleKey,
      englishName: entry.moduleKey,
      description: "",
      accent: "blue",
      projectCount: entry.projects.length,
      nodeCount: 0,
      enabled: entry.enabled ?? true,
      projects: entry.projects,
    })),
    totals: { projects: 0, nodes: 0 },
    openCases: [1, 2, 3],
  } as unknown as TrainingCatalog;
}

const ids = (list: PoolProject[]) => list.map((item) => item.id).sort((left, right) => left - right);

describe("仿真客户池", () => {
  it("优先派未办结项目，跳过隐藏 / 禁止操作 / 非本岗位模块与停用模块", () => {
    const pool = simulationPoolOf(
      teller,
      catalogWith([
        {
          moduleKey: "counter",
          projects: [
            project("counter", 1, 1, 2),
            project("counter", 2, 2, 2),
            project("counter", 3, 0, 1, { visible: false }),
            project("counter", 4, 0, 1, { operable: false }),
          ],
        },
        { moduleKey: "pay", projects: [project("pay", 5, 0, 1)] },
        { moduleKey: "credit", projects: [project("credit", 6, 0, 1)] },
        { moduleKey: "itl", enabled: false, projects: [project("itl", 7, 0, 1)] },
      ]),
    );
    expect(ids(pool)).toEqual([1, 5]);
  });

  it("岗位覆盖的项目全部办结后回退到已完成项目复训，避免考核日开出 0 客户空场", () => {
    const pool = simulationPoolOf(
      teller,
      catalogWith([
        { moduleKey: "counter", projects: [project("counter", 1, 2, 2), project("counter", 2, 1, 1)] },
        {
          moduleKey: "pay",
          projects: [project("pay", 3, 3, 3), project("pay", 4, 3, 3, { visible: false })],
        },
      ]),
    );
    expect(ids(pool)).toEqual([1, 2, 3]);
  });

  it("完全没有可见可操作项目时返回空池（由开门逻辑拦截，不进入空场营业）", () => {
    const pool = simulationPoolOf(
      teller,
      catalogWith([
        {
          moduleKey: "counter",
          projects: [project("counter", 1, 0, 1, { visible: false }), project("counter", 2, 0, 1, { operable: false })],
        },
        { moduleKey: "credit", projects: [project("credit", 3, 0, 1)] },
      ]),
    );
    expect(pool).toEqual([]);
  });
});
