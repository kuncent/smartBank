// 从《四模块三套案例_校验字段与正确答案.xlsx》解析产物生成 apps/api/vendor/excel-content.json
// 用法：node scripts/import-excel-content.mjs [parsed.json 路径]
// parsed.json 由工作簿三个 sheet 解析得到：{ projects: [{ module, projectId, chapter, name, nodes: [...] }] }
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const parsedPath = process.argv[2] || path.join(root, "tmp/excel-import/parsed.json");
const parsed = JSON.parse(fs.readFileSync(parsedPath, "utf8"));

// Excel 中与旧引擎不同名、但业务语义相同的节点：按旧节点名找到原型节点类型。
const SPECIAL = {
  "counter:8:通知存款预约": "通知存款支取通知登记",
  "counter:8:通知存款预约取消": "通知存款支取通知取消",
  "counter:20:信用卡取现": "信用卡溢缴款取现",
  "counter:23:信用卡挂失": "信用卡正式挂失",
  "pay:8:银行承兑汇票兑付": "银行承兑汇票兑付（承兑行付款）",
  "pay:10:银行支票兑付": "付款行支票兑付",
  "pay:12:来账登记": "收款行来账登记",
  "pay:12:来账复核": "收款行来账复核",
  "pay:12:往账登记": "付款行往账登记",
  "pay:12:往账复核": "付款行往账复核",
};
const VENDOR = {
  counter: ["counter", ["v3_data.js", "v3_engine.js"]],
  pay: ["pay", ["p_data1.js", "p_data2.js", "p_engine.js"]],
  credit: ["credit", ["c_data1.js", "c_data2.js", "c_engine.js"]],
  itl: ["itl", ["i_data1.js", "i_data2.js", "i_data3.js", "i_engine.js"]],
};

function loadRawProjects(moduleKey) {
  const [dir, files] = VENDOR[moduleKey];
  const source = files
    .map((file) => fs.readFileSync(path.join(root, "apps/api/vendor", dir, file), "utf8"))
    .join("\n");
  const storage = new Map();
  const sandbox = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    document: { querySelector: () => null, getElementById: () => null, body: {} },
    FK: { upper: (value) => String(value), cellStr: (value) => String(value) },
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(`${source}\nglobalThis.__RAW__ = PROJECTS;`, context, { filename: `vendor/${moduleKey}.js`, timeout: 30_000 });
  return context.__RAW__.map((project) => ({ id: project.id, nodes: project.nodes.map((node) => node[0]) }));
}

const raw = Object.fromEntries(Object.keys(VENDOR).map((moduleKey) => [moduleKey, loadRawProjects(moduleKey)]));
const modules = {};
for (const moduleKey of Object.keys(VENDOR)) {
  const list = parsed.projects
    .filter((project) => project.module === moduleKey)
    .sort((left, right) => left.projectId - right.projectId);
  modules[moduleKey] = {
    projects: list.map((project) => {
      const rawProject = raw[moduleKey].find((item) => item.id === project.projectId);
      if (!rawProject) throw new Error(`missing raw project ${moduleKey}:${project.projectId}`);
      return {
        id: project.projectId,
        name: project.name,
        chapter: project.chapter,
        // Excel 行序在个别项目里与业务流程相反（如支票兑付排在提回借方复核之前、来账排在往账之前），
        // 统一按旧引擎原型节点序号（src）升序排列，保证节点顺序与故事任务、前置依赖及业务规则一致。
        nodes: project.nodes
          .map((node) => {
            const srcName = SPECIAL[`${moduleKey}:${project.projectId}:${node.name}`] ?? node.name;
            const src = rawProject.nodes.indexOf(srcName);
            if (src < 0) throw new Error(`unmapped node ${moduleKey}:${project.projectId}:${node.name}`);
            return {
              src,
              name: node.name,
              role: node.role,
              doc: node.doc,
              fields: node.fields.map((field) => ({
                label: field.label,
                key: field.key,
                ctrl: field.type,
                mode: field.mode,
                a: [field.a1, field.a2, field.a3],
                changed: field.changed === "是",
                tip: field.tip,
                note: field.note,
              })),
            };
          })
          .sort((left, right) => left.src - right.src),
      };
    }),
  };
}
const outPath = path.join(root, "apps/api/vendor/excel-content.json");
fs.writeFileSync(outPath, JSON.stringify({ version: 1, source: "四模块三套案例_校验字段与正确答案.xlsx", modules }));
console.log("written", outPath, fs.statSync(outPath).size, "bytes");
