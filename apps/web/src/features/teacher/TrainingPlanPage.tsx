import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Download, RefreshCw, Users } from "lucide-react";
import type {
  TrainingAuditLog,
  TrainingCaseNo,
  TrainingCatalog,
  TrainingDisplayMode,
  TrainingHandoffMode,
  TrainingModuleKey,
  TrainingProgressView,
  TrainingProjectSetting,
  TrainingSettings,
} from "@smartbank/domain";
import { apiRequest, downloadCsv, formatTime } from "../../lib/api";
import "./training-plan.css";

interface TeacherClassInfo {
  id: number;
  name: string;
  grade?: string;
  studentCount: number;
  enabledModules: number;
  moduleCount: number;
}

interface ClassSettingsPayload {
  classId: number;
  className: string;
  settings: TrainingSettings;
}

interface ClassScoresPayload {
  classId: number;
  className: string;
  moduleWeights: Record<TrainingModuleKey, number>;
  students: Array<{ userId: string; name: string; studentId: string; scores: TrainingProgressView }>;
  average: { overall: number; modules: Record<string, number> };
}

interface LogsPayload {
  logs: TrainingAuditLog[];
}

const moduleKeys: TrainingModuleKey[] = ["counter", "pay", "credit", "itl"];

const moduleNames: Record<TrainingModuleKey, string> = {
  counter: "柜面业务",
  pay: "支付结算",
  credit: "信贷业务",
  itl: "国际结算",
};

const caseLabels: Record<TrainingCaseNo, string> = {
  1: "第 1 次 · 教学案例",
  2: "第 2 次 · 练习案例",
  3: "第 3 次 · 考试案例",
};

const handoffModeLabels: Record<TrainingHandoffMode, { title: string; hint: string }> = {
  switch: { title: "单人换岗", hint: "学生本人切换到目标岗位后确认接手，全流程可独自完成" },
  peer: { title: "同学接力", hint: "双人/小组实训：须由同班同学或教师确认接手" },
  teacher: { title: "教师审批", hint: "统一讲评：仅教师或管理员确认接手" },
};

type TriState = "on" | "off" | "mixed";

function triOf(values: boolean[]): TriState {
  if (values.length === 0) return "off";
  if (values.every((value) => value)) return "on";
  if (values.every((value) => !value)) return "off";
  return "mixed";
}

function projectSettingOf(settings: TrainingSettings | undefined, moduleKey: TrainingModuleKey, projectId: number) {
  return settings?.modules[moduleKey].projects[String(projectId)];
}

function resolvedProject(settings: TrainingSettings | undefined, moduleKey: TrainingModuleKey, projectId: number): TrainingProjectSetting {
  return {
    visible: true,
    operable: true,
    feedback: "full",
    exportAllowed: true,
    ...projectSettingOf(settings, moduleKey, projectId),
  };
}

/** 与默认值一致的设置不落库，避免计划里堆积冗余键。 */
function cleanProjectSetting(
  setting: TrainingProjectSetting,
  defaultCase: TrainingCaseNo,
): TrainingProjectSetting | null {
  const next: TrainingProjectSetting = {
    visible: setting.visible,
    operable: setting.visible ? setting.operable : false,
  };
  if (setting.caseNo && setting.caseNo !== defaultCase) next.caseNo = setting.caseNo;
  if (setting.feedback === "verdict") next.feedback = "verdict";
  if (setting.exportAllowed === false) next.exportAllowed = false;
  const isDefault =
    next.visible &&
    next.operable &&
    next.caseNo === undefined &&
    next.feedback === undefined &&
    next.exportAllowed === undefined;
  return isDefault ? null : next;
}

function cloneSettings(settings: TrainingSettings): TrainingSettings {
  return JSON.parse(JSON.stringify(settings)) as TrainingSettings;
}

export function TeacherTrainingPlanPage() {
  const queryClient = useQueryClient();
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const [activeModule, setActiveModule] = useState<TrainingModuleKey>("counter");
  const [selectedProjects, setSelectedProjects] = useState<number[]>([]);
  const [localSettings, setLocalSettings] = useState<Record<number, TrainingSettings>>({});
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const initialized = useRef(false);

  const classesQuery = useQuery({
    queryKey: ["tp-classes"],
    queryFn: () => apiRequest<{ classes: TeacherClassInfo[] }>("/api/teacher/training/classes"),
  });

  const catalogQuery = useQuery({
    queryKey: ["tp-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
  });

  const settingsQuery = useQuery({
    queryKey: ["tp-settings", selectedClassIds],
    enabled: selectedClassIds.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(
        selectedClassIds.map(async (classId) => {
          const payload = await apiRequest<ClassSettingsPayload>(`/api/teacher/training/settings?classId=${classId}`);
          return [classId, payload.settings] as const;
        }),
      );
      return Object.fromEntries(entries) as Record<number, TrainingSettings>;
    },
  });

  const scoresQuery = useQuery({
    queryKey: ["tp-scores", selectedClassIds],
    enabled: selectedClassIds.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(
        selectedClassIds.map((classId) => apiRequest<ClassScoresPayload>(`/api/teacher/training/scores?classId=${classId}`)),
      );
      return entries;
    },
  });

  const logsQuery = useQuery({
    queryKey: ["tp-logs", selectedClassIds],
    enabled: selectedClassIds.length > 0,
    queryFn: async () => {
      const entries = await Promise.all(
        selectedClassIds.map((classId) => apiRequest<LogsPayload>(`/api/teacher/training/logs?classId=${classId}`)),
      );
      return entries.flatMap((entry) => entry.logs);
    },
  });

  const classes = classesQuery.data?.classes ?? [];
  const catalog = catalogQuery.data;
  const modules = catalog?.modules ?? [];
  const activeProjects = useMemo(
    () => modules.find((module) => module.key === activeModule)?.projects ?? [],
    [modules, activeModule],
  );

  useEffect(() => {
    if (initialized.current || classes.length === 0) return;
    initialized.current = true;
    setSelectedClassIds([classes[0].id]);
  }, [classes]);

  useEffect(() => {
    setSelectedProjects([]);
  }, [activeModule]);

  useEffect(() => {
    if (!settingsQuery.data) return;
    setLocalSettings(settingsQuery.data);
    setDirty(false);
  }, [settingsQuery.data]);

  useEffect(() => {
    setDirty(false);
  }, [selectedClassIds]);

  const saveMutation = useMutation({
    mutationFn: async (snapshot: Record<number, TrainingSettings>) => {
      await Promise.all(
        selectedClassIds.map((classId) => {
          const settings = snapshot[classId];
          if (!settings) return Promise.resolve();
          return apiRequest<ClassSettingsPayload>("/api/teacher/training/settings", {
            method: "PUT",
            body: JSON.stringify({ classId, settings }),
          });
        }),
      );
    },
    onSuccess: () => {
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
      void queryClient.invalidateQueries({ queryKey: ["tp-logs", selectedClassIds] });
    },
    onError: (error) => {
      setNotice(error instanceof Error ? error.message : "保存失败，请重试");
    },
  });

  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      saveMutation.mutate(localSettings);
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, localSettings]);

  const applyToSelected = (updater: (settings: TrainingSettings, classId: number) => TrainingSettings) => {
    setLocalSettings((previous) => {
      const next = { ...previous };
      selectedClassIds.forEach((classId) => {
        const current = previous[classId];
        if (!current) return;
        next[classId] = updater(cloneSettings(current), classId);
      });
      return next;
    });
    setDirty(true);
  };

  const activeModuleSetting = localSettings[selectedClassIds[0]]?.modules[activeModule];

  const patchProject = (projectId: number, patch: Partial<TrainingProjectSetting>) => {
    applyToSelected((settings) => {
      const module = settings.modules[activeModule];
      const key = String(projectId);
      const merged: TrainingProjectSetting = {
        ...(module.projects[key] ?? { visible: true, operable: true }),
        ...patch,
      };
      if (!merged.visible) merged.operable = false;
      const cleaned = cleanProjectSetting(merged, module.defaultCase);
      if (cleaned) module.projects[key] = cleaned;
      else delete module.projects[key];
      return settings;
    });
  };

  const patchSelectedProjects = (patch: Partial<TrainingProjectSetting>) => {
    if (selectedProjects.length === 0) {
      setNotice("请先勾选要设置的项目，或点全选");
      return;
    }
    applyToSelected((settings) => {
      const module = settings.modules[activeModule];
      selectedProjects.forEach((projectId) => {
        const key = String(projectId);
        const merged: TrainingProjectSetting = {
          ...(module.projects[key] ?? { visible: true, operable: true }),
          ...patch,
        };
        if (patch.visible === false) merged.operable = false;
        if (patch.visible === true && patch.operable === undefined) merged.operable = true;
        const cleaned = cleanProjectSetting(merged, module.defaultCase);
        if (cleaned) module.projects[key] = cleaned;
        else delete module.projects[key];
      });
      return settings;
    });
  };

  const patchModule = (patch: Partial<TrainingSettings["modules"][TrainingModuleKey]>) => {
    applyToSelected((settings) => {
      settings.modules[activeModule] = { ...settings.modules[activeModule], ...patch };
      return settings;
    });
  };

  const setDefaultCase = (caseNo: TrainingCaseNo) => {
    applyToSelected((settings) => {
      const module = settings.modules[activeModule];
      module.defaultCase = caseNo;
      // 设为默认会清除该模块全部项目级指定，回到统一口径（REQ-T-24）。
      module.projects = {};
      return settings;
    });
    setNotice(`已把「${moduleNames[activeModule]}」默认案例设为${caseLabels[caseNo]}，并清除该项目级指定。`);
  };

  const setCaseWeights = (index: number, value: number) => {
    applyToSelected((settings) => {
      const weights = [...settings.modules[activeModule].caseWeights] as [number, number, number];
      weights[index] = Math.max(0, Math.min(100, Math.round(value)));
      settings.modules[activeModule].caseWeights = weights;
      return settings;
    });
  };

  const setModuleWeight = (moduleKey: TrainingModuleKey, value: number) => {
    applyToSelected((settings) => {
      settings.moduleWeights = {
        ...settings.moduleWeights,
        [moduleKey]: Math.max(0, Math.min(100, Math.round(value))),
      };
      return settings;
    });
  };

  const setHandoffMode = (mode: TrainingHandoffMode) => {
    applyToSelected((settings) => {
      settings.handoffMode = mode;
      return settings;
    });
    setNotice(`岗位接力模式已设为「${handoffModeLabels[mode].title}」，发布后生效。`);
  };

  const handoffMode = localSettings[selectedClassIds[0]]?.handoffMode ?? "switch";

  const caseWeightSum = activeModuleSetting?.caseWeights.reduce((sum, item) => sum + item, 0) ?? 0;
  const moduleWeightSum =
    moduleKeys.reduce((sum, key) => sum + (localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0), 0) || 0;
  const weightsValid = caseWeightSum === 100 && moduleWeightSum === 100;

  const toggleClass = (classId: number) => {
    setSelectedClassIds((previous) =>
      previous.includes(classId) ? previous.filter((id) => id !== classId) : [...previous, classId],
    );
  };

  const toggleProject = (projectId: number) => {
    setSelectedProjects((previous) =>
      previous.includes(projectId) ? previous.filter((id) => id !== projectId) : [...previous, projectId],
    );
  };

  const allProjectIds = activeProjects.map((project) => project.id);
  const allSelected = allProjectIds.length > 0 && selectedProjects.length === allProjectIds.length;

  const projectTri = (projectId: number, field: "visible" | "operable") =>
    triOf(selectedClassIds.map((classId) => resolvedProject(localSettings[classId], activeModule, projectId)[field]));

  const projectCaseTri = (projectId: number) => {
    const values = selectedClassIds.map((classId) => {
      const module = localSettings[classId]?.modules[activeModule];
      return projectSettingOf(localSettings[classId], activeModule, projectId)?.caseNo ?? module?.defaultCase ?? 1;
    });
    return values.every((value) => value === values[0]) ? values[0] : null;
  };

  const projectFeedbackTri = (projectId: number) => {
    const values = selectedClassIds.map(
      (classId) => resolvedProject(localSettings[classId], activeModule, projectId).feedback ?? "full",
    );
    return values.every((value) => value === values[0]) ? values[0] : null;
  };

  const projectExportTri = (projectId: number) => {
    const values = selectedClassIds.map(
      (classId) => resolvedProject(localSettings[classId], activeModule, projectId).exportAllowed ?? true,
    );
    return values.every((value) => value === values[0]) ? values[0] : null;
  };

  const openCount = activeProjects.filter(
    (project) => resolvedProject(localSettings[selectedClassIds[0]], activeModule, project.id).visible,
  ).length;
  const hiddenCount = activeProjects.length - openCount;
  const blockedCount = activeProjects.filter((project) => {
    const setting = resolvedProject(localSettings[selectedClassIds[0]], activeModule, project.id);
    return setting.visible && !setting.operable;
  }).length;

  const mergedStudents = useMemo(() => {
    const map = new Map<string, { studentId: string; name: string; className: string; scores: TrainingProgressView }>();
    (scoresQuery.data ?? []).forEach((payload) => {
      payload.students.forEach((student) => {
        if (map.has(student.studentId)) return;
        map.set(student.studentId, {
          studentId: student.studentId,
          name: student.name,
          className: payload.className,
          scores: student.scores,
        });
      });
    });
    return [...map.values()].sort((a, b) => a.studentId.localeCompare(b.studentId));
  }, [scoresQuery.data]);

  const classAverage = useMemo(() => {
    if (mergedStudents.length === 0) return 0;
    return Math.round(mergedStudents.reduce((sum, item) => sum + item.scores.overall, 0) / mergedStudents.length);
  }, [mergedStudents]);

  const exportScores = () => {
    const header = ["学号", "姓名", "班级", "柜面业务", "支付结算", "信贷业务", "国际结算", "课程总评", "等级"];
    const rows = mergedStudents.map((student) => [
      student.studentId,
      student.name,
      student.className,
      ...moduleKeys.map(
        (key) => student.scores.modules.find((item) => item.moduleKey === key)?.score ?? "缺考",
      ),
      student.scores.overall,
      student.scores.grade ?? "缺考",
    ]);
    downloadCsv(`实训成绩单_${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
  };

  const logs = (logsQuery.data ?? []).slice().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
  const totalStudents = classes
    .filter((item) => selectedClassIds.includes(item.id))
    .reduce((sum, item) => sum + item.studentCount, 0);

  if (classesQuery.isLoading || catalogQuery.isLoading) {
    return <div className="page-loading">正在加载实训计划...</div>;
  }

  return (
    <div className="tp-page">
      <header className="tp-head">
        <div>
          <span className="tp-eyebrow">TEACHING PLAN · 实训计划与权限</span>
          <h1>实训计划</h1>
          <p>选中班级 → 勾选项目 → 设置开放权限与案例，修改即时保存并下发到学生端。</p>
        </div>
        <div className="tp-head-actions">
          <span className={dirty ? "tp-save-state is-dirty" : "tp-save-state"}>
            {dirty ? "保存中…" : savedAt ? `已保存 ${savedAt}` : "已与最新计划同步"}
          </span>
          <button className="tp-btn tp-btn-primary" onClick={() => saveMutation.mutate(localSettings)} disabled={!weightsValid || saveMutation.isPending}>
            保存并发布
          </button>
        </div>
      </header>

      <nav className="tp-steps">
        <a href="#tp-step-class">01 设置对象<span>{selectedClassIds.length} 班</span></a>
        <a href="#tp-step-projects">02 选择项目<span>{activeProjects.length} 项</span></a>
        <a href="#tp-step-settings">03 设置权限与案例<span>开放 {openCount}</span></a>
        <a href="#tp-step-scores">04 成绩与日志</a>
      </nav>

      {notice ? (
        <div className="tp-notice" role="status">
          {notice}
          <button onClick={() => setNotice(null)} aria-label="关闭提示">×</button>
        </div>
      ) : null}

      <section className="tp-card" id="tp-step-class">
        <div className="tp-card-head">
          <h2>01 设置对象</h2>
          <span>多选班级后，后续设置同时写入所有已选班级。</span>
        </div>
        <div className="tp-classes">
          {classes.map((item) => {
            const active = selectedClassIds.includes(item.id);
            return (
              <button key={item.id} className={active ? "tp-class is-active" : "tp-class"} onClick={() => toggleClass(item.id)}>
                <i />
                <b>{item.name}</b>
                <small>{item.studentCount} 人 · {item.enabledModules}/{item.moduleCount} 模块</small>
              </button>
            );
          })}
          <button
            className="tp-class tp-class-all"
            onClick={() => setSelectedClassIds(selectedClassIds.length === classes.length ? [] : classes.map((item) => item.id))}
          >
            {selectedClassIds.length === classes.length ? "取消全选" : "全部班级"}
          </button>
        </div>
        <p className="tp-class-summary">
          <Users size={14} /> 已选 {selectedClassIds.length} 班 · {totalStudents} 人
        </p>
      </section>

      <section className="tp-card" id="tp-step-projects">
        <div className="tp-card-head">
          <h2>02 选择项目</h2>
          <span>先选模块，再勾选要批量调整的项目。</span>
        </div>

        <div className="tp-modules">
          {moduleKeys.map((key) => {
            const enabledTri = triOf(selectedClassIds.map((classId) => localSettings[classId]?.modules[key].enabled ?? true));
            return (
              <button
                key={key}
                className={key === activeModule ? "tp-module is-active" : "tp-module"}
                onClick={() => setActiveModule(key)}
              >
                <b>{moduleNames[key]}</b>
                <small>
                  {enabledTri === "on" ? "已启用" : enabledTri === "off" ? "已停用" : "部分启用"}
                  {enabledTri === "mixed" ? " · 仅部分班级" : ""}
                </small>
                {enabledTri === "mixed" ? <em className="tp-dot-mixed" /> : null}
              </button>
            );
          })}
        </div>

        <div className="tp-module-bar">
          <div>
            <strong>{moduleNames[activeModule]}</strong>
            <span>
              开放 {openCount} / {activeProjects.length} 个项目 · 隐藏 {hiddenCount} · 禁止操作 {blockedCount}
            </span>
          </div>
          <button
            className={activeModuleSetting?.enabled === false ? "tp-switch is-off" : "tp-switch"}
            onClick={() => patchModule({ enabled: !(activeModuleSetting?.enabled ?? true) })}
          >
            <i />
            {activeModuleSetting?.enabled === false ? "启用模块" : "停用模块"}
          </button>
        </div>

        <div className="tp-toolbar">
          <label className="tp-check">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => setSelectedProjects(allSelected ? [] : allProjectIds)}
            />
            全选
          </label>
          <span className="tp-toolbar-count">已选 {selectedProjects.length} / {activeProjects.length} 项</span>
          <div className="tp-toolbar-group">
            <button onClick={() => patchSelectedProjects({ visible: true, operable: true })}>开放</button>
            <button onClick={() => patchSelectedProjects({ visible: true, operable: false })}>仅可见</button>
            <button onClick={() => patchSelectedProjects({ visible: false })}>隐藏</button>
            <button onClick={() => patchSelectedProjects({ visible: true, operable: true, caseNo: undefined, feedback: "full", exportAllowed: true })}>
              恢复全部开放
            </button>
          </div>
          <div className="tp-toolbar-group">
            <select
              defaultValue=""
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                patchSelectedProjects(value === "follow" ? { caseNo: undefined } : { caseNo: Number(value) as TrainingCaseNo });
                event.target.value = "";
              }}
            >
              <option value="">案例包批量…</option>
              <option value="follow">跟随默认</option>
              <option value="1">第 1 次 · 教学</option>
              <option value="2">第 2 次 · 练习</option>
              <option value="3">第 3 次 · 考试</option>
            </select>
            <select
              defaultValue=""
              onChange={(event) => {
                const value = event.target.value as TrainingDisplayMode | "";
                if (!value) return;
                patchSelectedProjects({ feedback: value });
                event.target.value = "";
              }}
            >
              <option value="">解答档位批量…</option>
              <option value="full">含解析</option>
              <option value="verdict">仅正误</option>
            </select>
            <select
              defaultValue=""
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                patchSelectedProjects({ exportAllowed: value === "allow" });
                event.target.value = "";
              }}
            >
              <option value="">导出权限批量…</option>
              <option value="allow">允许导出</option>
              <option value="deny">禁止导出</option>
            </select>
          </div>
        </div>

        <div className="tp-table-wrap">
          <table className="tp-table">
            <thead>
              <tr>
                <th className="tp-col-check" />
                <th>项目</th>
                <th>节点</th>
                <th>可见</th>
                <th>可操作</th>
                <th>案例套包</th>
                <th>提交后</th>
                <th>导出</th>
              </tr>
            </thead>
            <tbody>
              {activeProjects.map((project) => {
                const visibleTri = projectTri(project.id, "visible");
                const operableTri = projectTri(project.id, "operable");
                const caseValue = projectCaseTri(project.id);
                const feedbackValue = projectFeedbackTri(project.id);
                const exportValue = projectExportTri(project.id);
                const setting = resolvedProject(localSettings[selectedClassIds[0]], activeModule, project.id);
                const rowClass = !setting.visible
                  ? "tp-row is-hidden"
                  : !setting.operable
                    ? "tp-row is-blocked"
                    : visibleTri === "mixed"
                      ? "tp-row is-mixed"
                      : "tp-row";
                return (
                  <tr key={project.id} className={rowClass}>
                    <td className="tp-col-check">
                      <input
                        type="checkbox"
                        checked={selectedProjects.includes(project.id)}
                        onChange={() => toggleProject(project.id)}
                      />
                    </td>
                    <td>
                      <b className="tp-project-name">{project.name}</b>
                      <small className="tp-project-meta">{project.chapter} · {project.domain}</small>
                    </td>
                    <td className="tp-muted">{project.nodeCount}</td>
                    <td>
                      <button
                        className={`tp-toggle ${visibleTri === "on" ? "is-on" : visibleTri === "mixed" ? "is-mixed" : ""}`}
                        onClick={() =>
                          patchProject(project.id, {
                            visible: visibleTri !== "on",
                            ...(visibleTri !== "on" ? { operable: true } : {}),
                          })
                        }
                        title={visibleTri === "mixed" ? "部分班级不同" : undefined}
                      >
                        <i />
                      </button>
                    </td>
                    <td>
                      {visibleTri === "off" ? (
                        <span className="tp-placeholder">—</span>
                      ) : (
                        <button
                          className={`tp-toggle ${operableTri === "on" ? "is-on" : operableTri === "mixed" ? "is-mixed" : ""}`}
                          onClick={() => patchProject(project.id, { operable: operableTri !== "on" })}
                          title={operableTri === "mixed" ? "部分班级不同" : undefined}
                        >
                          <i />
                        </button>
                      )}
                    </td>
                    <td>
                      <select
                        className={caseValue === null ? "tp-select is-mixed" : projectSettingOf(localSettings[selectedClassIds[0]], activeModule, project.id)?.caseNo ? "tp-select is-set" : "tp-select"}
                        value={caseValue === null ? "mixed" : String(caseValue)}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value === "mixed") return;
                          patchProject(project.id, value === "follow" ? { caseNo: undefined } : { caseNo: Number(value) as TrainingCaseNo });
                        }}
                      >
                        {caseValue === null ? <option value="mixed">部分班级不同</option> : null}
                        <option value="follow">
                          跟随默认 · 第 {activeModuleSetting?.defaultCase ?? 1} 次
                        </option>
                        <option value="1">第 1 次 · 教学</option>
                        <option value="2">第 2 次 · 练习</option>
                        <option value="3">第 3 次 · 考试</option>
                      </select>
                    </td>
                    <td>
                      <select
                        className="tp-select"
                        value={feedbackValue ?? "mixed"}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value === "mixed") return;
                          patchProject(project.id, { feedback: value as TrainingDisplayMode });
                        }}
                      >
                        {feedbackValue === null ? <option value="mixed">部分不同</option> : null}
                        <option value="full">含解析</option>
                        <option value="verdict">仅正误</option>
                      </select>
                    </td>
                    <td>
                      <button
                        className={`tp-toggle ${exportValue === true ? "is-on" : exportValue === null ? "is-mixed" : ""}`}
                        onClick={() => patchProject(project.id, { exportAllowed: exportValue !== true })}
                      >
                        <i />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tp-card" id="tp-step-settings">
        <div className="tp-card-head">
          <h2>03 案例与权重</h2>
          <span>案例包与权重按模块独立生效；权重合计须为 100%。</span>
        </div>

        <div className="tp-case-cards">
          {([1, 2, 3] as TrainingCaseNo[]).map((caseNo) => (
            <button
              key={caseNo}
              className={activeModuleSetting?.defaultCase === caseNo ? "tp-case is-active" : "tp-case"}
              onClick={() => setDefaultCase(caseNo)}
            >
              <span>{caseLabels[caseNo]}</span>
              <small>
                {caseNo === 1 ? "提示与重置开放" : caseNo === 2 ? "独立练习" : "关闭提示与重置"}
              </small>
              {activeModuleSetting?.defaultCase === caseNo ? <em>正在使用</em> : <em>设为默认</em>}
            </button>
          ))}
        </div>

        <div className="tp-weight-block">
          <h3>岗位接力 · 跨角色环节由谁确认接手</h3>
          <div className="tp-case-cards">
            {(["switch", "peer", "teacher"] as TrainingHandoffMode[]).map((mode) => (
              <button
                key={mode}
                className={handoffMode === mode ? "tp-case is-active" : "tp-case"}
                onClick={() => setHandoffMode(mode)}
              >
                <span>{handoffModeLabels[mode].title}</span>
                <small>{handoffModeLabels[mode].hint}</small>
                {handoffMode === mode ? <em>正在使用</em> : <em>切换</em>}
              </button>
            ))}
          </div>
        </div>

        <div className="tp-weight-block">
          <h3>模块内三次案例权重</h3>
          <div className="tp-weight-row">
            {[0, 1, 2].map((index) => (
              <label key={index}>
                <span>{caseLabels[(index + 1) as TrainingCaseNo]}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={activeModuleSetting?.caseWeights[index] ?? 0}
                  onChange={(event) => setCaseWeights(index, Number(event.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={activeModuleSetting?.caseWeights[index] ?? 0}
                  onChange={(event) => setCaseWeights(index, Number(event.target.value))}
                />
              </label>
            ))}
            <strong className={caseWeightSum === 100 ? "tp-sum is-ok" : "tp-sum is-bad"}>
              合计 {caseWeightSum}%
            </strong>
          </div>
        </div>

        <div className="tp-weight-block">
          <h3>课程总评 · 模块权重</h3>
          <div className="tp-weight-row">
            {moduleKeys.map((key) => (
              <label key={key}>
                <span>{moduleNames[key]}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0}
                  onChange={(event) => setModuleWeight(key, Number(event.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0}
                  onChange={(event) => setModuleWeight(key, Number(event.target.value))}
                />
              </label>
            ))}
            <strong className={moduleWeightSum === 100 ? "tp-sum is-ok" : "tp-sum is-bad"}>
              合计 {moduleWeightSum}%
            </strong>
          </div>
          <div className="tp-weight-foot">
            <button
              className="tp-btn"
              onClick={() =>
                applyToSelected((settings) => {
                  settings.moduleWeights = { counter: 25, pay: 25, credit: 25, itl: 25 };
                  return settings;
                })
              }
            >
              恢复均分
            </button>
            {!weightsValid ? <span className="tp-invalid">权重合计不为 100%，暂不可发布</span> : null}
          </div>
        </div>
      </section>

      <section className="tp-card" id="tp-step-scores">
        <div className="tp-card-head">
          <h2>04 成绩与操作日志</h2>
          <span>成绩按真实作答进度汇总，未做的模块按 0 分参与课程总评。</span>
          <div className="tp-card-actions">
            <button className="tp-btn" onClick={() => void scoresQuery.refetch()}><RefreshCw size={14} />刷新</button>
            <button className="tp-btn tp-btn-primary" onClick={exportScores} disabled={mergedStudents.length === 0}>
              <Download size={14} />导出成绩单
            </button>
          </div>
        </div>

        <div className="tp-kpis">
          <div><span>参训人数</span><b>{mergedStudents.length}</b></div>
          <div><span>课程平均分</span><b>{classAverage}</b></div>
          <div><span>及格人数</span><b>{mergedStudents.filter((item) => item.scores.overall >= 60).length}</b></div>
          <div><span>及格率</span><b>{mergedStudents.length ? Math.round((mergedStudents.filter((item) => item.scores.overall >= 60).length / mergedStudents.length) * 100) : 0}%</b></div>
        </div>

        <div className="tp-table-wrap">
          <table className="tp-table tp-score-table">
            <thead>
              <tr>
                <th>学号</th>
                <th>姓名</th>
                <th>班级</th>
                {moduleKeys.map((key) => <th key={key}>{moduleNames[key]}</th>)}
                <th>总评</th>
                <th>等级</th>
              </tr>
            </thead>
            <tbody>
              {mergedStudents.length === 0 ? (
                <tr><td colSpan={9} className="tp-empty">暂无成绩数据</td></tr>
              ) : (
                mergedStudents.map((student) => (
                  <tr key={student.studentId}>
                    <td>{student.studentId}</td>
                    <td>{student.name}</td>
                    <td className="tp-muted">{student.className}</td>
                    {moduleKeys.map((key) => (
                      <td key={key}>{student.scores.modules.find((item) => item.moduleKey === key)?.score ?? 0}</td>
                    ))}
                    <td><b>{student.scores.overall}</b></td>
                    <td>{student.scores.grade ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="tp-logs">
          <h3>操作日志 · 最近 20 条</h3>
          {logs.length === 0 ? (
            <p className="tp-empty">暂无操作记录</p>
          ) : (
            <ul>
              {logs.map((log) => (
                <li key={log.id}>
                  <span>{formatTime(log.at)}</span>
                  <b>{log.actorName}</b>
                  <em>{log.action}</em>
                  <small>{log.detail ?? ""}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <footer className="tp-foot">
        <ClipboardList size={14} /> 教学计划即时保存 · 学生端刷新后按新计划生效
        {weightsValid ? <CheckCircle2 size={14} className="tp-ok" /> : null}
      </footer>
    </div>
  );
}
