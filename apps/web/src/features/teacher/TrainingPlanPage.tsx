import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Download, RefreshCw, ScrollText, SlidersHorizontal, Users } from "lucide-react";
import type {
  TrainingAuditLog,
  TrainingCaseNo,
  TrainingCatalog,
  TrainingDisplayMode,
  TrainingEffectiveScoreMode,
  TrainingHandoffMode,
  TrainingModuleKey,
  TrainingModuleScore,
  TrainingProgressView,
  TrainingProjectSetting,
  TrainingSettings,
} from "@smartbank/domain";
import { firstOpenCase } from "@smartbank/domain";
import { V9Shell } from "../../components/V9Shell";
import { apiRequest, downloadCsv, formatTime } from "../../lib/api";
import { Button, Modal } from "../../components/ui";
import {
  classroomPill,
  describeApiError,
  exportFileName,
  QueryError,
  reviewPill,
  TeacherCrumbs,
  TeacherHead,
  TeacherLoading,
  teacherNav,
  TeacherToasts,
  useTeacherToasts,
} from "./teacher-shared";
import { reconcileSavedSettings, stableStringify } from "./settings-sync";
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
  classIds: number[];
  classes: Array<{ classId: number; className: string; passLine: number }>;
  students: Array<{
    userId: string;
    name: string;
    studentId: string;
    classId: number;
    className: string;
    scores: TrainingProgressView;
    /** 服务端口径：没有任何办结或考核日证据的学生为缺考，不计入均分与及格率。 */
    scored: boolean;
    passLine: number;
  }>;
  metrics: { students: number; scored: number; absent: number; average: number; passed: number; passRate: number };
}

interface LogsPayload {
  items: TrainingAuditLog[];
  total: number;
  page: number;
  pageSize: number;
  /** 当前范围内的全部动作类型：筛选下拉的候选，不随分页与筛选变化。 */
  actions: string[];
  /** 兼容旧接口的保留口径字段：审计日志已全量保留，trimmed 恒为 false。 */
  limit?: number;
  trimmed?: boolean;
}

/** 导出日志单次拉取上限：服务端不再裁剪历史日志，一次最多取 5000 条。 */
const LOG_EXPORT_PAGE_SIZE = 5000;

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

/** 步骤条锚点对应的区块 id，按页面顺序排列：当前态与跳转都按这个顺序取。 */
const stepIds = ["tp-step-class", "tp-step-settings", "tp-step-projects", "tp-step-scores"] as const;

const handoffModeLabels: Record<TrainingHandoffMode, { title: string; hint: string }> = {
  switch: { title: "单人换岗", hint: "学生本人切换到目标岗位后确认接手，全流程可独自完成" },
  peer: { title: "同学接力", hint: "双人/小组实训：须由同班同学或教师确认接手" },
  teacher: { title: "教师审批", hint: "统一讲评：仅教师或管理员确认接手" },
};

const effectiveScoreModeLabels: Record<TrainingEffectiveScoreMode, { title: string; hint: string }> = {
  first: { title: "首次成绩", hint: "同一节点多次办结时，取第一次办结得分" },
  average: { title: "平均成绩", hint: "取该节点历次办结得分的平均值" },
  best: { title: "最高成绩", hint: "取该节点历次办结得分中的最高分" },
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
    feedback: "reason",
    exportAllowed: true,
    ...projectSettingOf(settings, moduleKey, projectId),
  };
}

/** 与默认值一致的设置不落库，避免计划里堆积冗余键。 */
function cleanProjectSetting(setting: TrainingProjectSetting): TrainingProjectSetting | null {
  const next: TrainingProjectSetting = {
    visible: setting.visible,
    operable: setting.visible ? setting.operable : false,
  };
  // 项目级套次只有「锁定」一种语义：显式选了第几套就落库，没选就是跟随第一个已开放套次。
  if (setting.caseNo) next.caseNo = setting.caseNo;
  if (setting.feedback && setting.feedback !== "reason") next.feedback = setting.feedback;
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

/** 逐叶子比较两份设置：返回不同的叶子数量，用作「未保存改动」的计数。 */
function diffCount(left: unknown, right: unknown): number {
  if (stableStringify(left) === stableStringify(right)) return 0;
  if (Array.isArray(left) && Array.isArray(right)) {
    let count = 0;
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      count += diffCount(left[index], right[index]);
    }
    return count;
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const a = left as Record<string, unknown>;
    const b = right as Record<string, unknown>;
    let count = 0;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      count += diffCount(a[key], b[key]);
    }
    return count;
  }
  return 1;
}

/** 服务端会校验全部模块的案例权重、模块权重与成绩构成；任一项不合规都不能发布。 */
function invalidReasons(settings: TrainingSettings | undefined): string[] {
  if (!settings) return ["设置尚未加载"];
  const reasons: string[] = [];
  for (const key of moduleKeys) {
    const total = settings.modules[key].caseWeights.reduce((sum, item) => sum + item, 0);
    if (total !== 100) reasons.push(`${moduleNames[key]}三次案例权重合计 ${total}%（须为 100%）`);
  }
  const moduleTotal = moduleKeys.reduce((sum, key) => sum + settings.moduleWeights[key], 0);
  if (moduleTotal !== 100) reasons.push(`四模块课程权重合计 ${moduleTotal}%（须为 100%）`);
  const scoreTotal = settings.scoreWeights.teaching + settings.scoreWeights.simulation;
  if (scoreTotal !== 100) reasons.push(`教学与仿真占比合计 ${scoreTotal}%（须为 100%）`);
  // 项目锁定的套次必须已对班级开放：锁在未开放套次上既读不到（会回落教学案例）也写不进，
  // 旧的此类配置还会把未开放案例的内容下发出去；服务端保存时同样会拒绝。
  const openCases = settings.openCases ?? [];
  for (const key of moduleKeys) {
    for (const [projectId, project] of Object.entries(settings.modules[key].projects)) {
      if (project.caseNo !== undefined && !openCases.includes(project.caseNo)) {
        reasons.push(`${moduleNames[key]} 项目 ${projectId} 锁定了第 ${project.caseNo} 套，但该套次尚未开放`);
      }
    }
  }
  return reasons;
}

/** 成绩单渲染：缺考与未计入由服务端口径决定，这里只负责显示。 */
function moduleScoreText(module: TrainingModuleScore | undefined) {
  if (!module || module.counted === false) return "未计入";
  return module.doneNodes > 0 ? String(module.score) : "缺考";
}

export function TeacherTrainingPlanPage() {
  const queryClient = useQueryClient();
  // 班级选择写进地址栏（?class=101,102）：刷新与分享链接都停在同一组班级。
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedClassIds = useMemo(
    () =>
      (searchParams.get("class") ?? "")
        .split(",")
        .map((item) => Number(item))
        .filter((id) => Number.isInteger(id) && id > 0),
    [searchParams],
  );
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const writeClassParam = useCallback(
    (next: number[]) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          if (next.length) params.set("class", next.join(","));
          else params.delete("class");
          // 班级是日志的筛选条件之一：换班后回到第 1 页。
          params.delete("page");
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [activeModule, setActiveModule] = useState<TrainingModuleKey>("counter");
  const [selectedProjects, setSelectedProjects] = useState<number[]>([]);
  const [localSettings, setLocalSettings] = useState<Record<number, TrainingSettings>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { toasts, pushToast, dismissToast } = useTeacherToasts();
  const [scope, setScope] = useState<"all" | "first">("all");
  const [confirm, setConfirm] = useState<{ title: string; detail: string; run: () => void } | null>(null);
  const [pendingSelection, setPendingSelection] = useState<number[] | null>(null);
  const [logKeyword, setLogKeyword] = useState("");
  const [logAction, setLogAction] = useState("");
  const [currentStep, setCurrentStep] = useState<string>(stepIds[0]);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const initialized = useRef(false);
  /** 每个班级上一份服务端设置快照：刷新回填时据此判断本地是否有未保存编辑。 */
  const serverSnapshots = useRef<Record<number, TrainingSettings>>({});

  // 日志分页写进地址栏（?page=2&size=20），写法与教师端「学生列表」一致：刷新与后退都停在同一页。
  const logPageSize = searchParams.get("size") === "20" ? 20 : 10;
  const requestedLogPage = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  /** 筛选、页码与每页条数都改地址栏；筛选用 replace 覆盖，页码与每页条数留一条历史供后退还原。 */
  const updateLogParams = useCallback(
    (patch: Record<string, string | null>, replace = false) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          Object.entries(patch).forEach(([key, value]) => {
            if (value === null || value === "") params.delete(key);
            else params.set(key, value);
          });
          return params;
        },
        { replace },
      );
    },
    [setSearchParams],
  );
  // 搜索词防抖：打字期间不逐键打接口，停下 250ms 再按新词取第 1 页。
  const [logQueryKeyword, setLogQueryKeyword] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setLogQueryKeyword(logKeyword.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [logKeyword]);
  /** 筛选一变就回到第 1 页，否则会停在空白页上。 */
  const applyLogFilter = (patch: { keyword?: string; action?: string }) => {
    if (patch.keyword !== undefined) setLogKeyword(patch.keyword);
    if (patch.action !== undefined) setLogAction(patch.action);
    updateLogParams({ page: null }, true);
  };

  const showNotice = (text: string, tone: "success" | "error" = "success") => pushToast({ tone, text });

  const classesQuery = useQuery({
    // 与外壳、消息中心的班级列表共用同一个查询键，同一个接口不再各拉一次。
    queryKey: ["shell-classes"],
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
    queryFn: () =>
      apiRequest<ClassScoresPayload>(`/api/teacher/training/scores?classIds=${selectedClassIds.join(",")}`),
  });

  const logsQuery = useQuery({
    queryKey: ["tp-logs", selectedClassIds, logAction, logQueryKeyword, requestedLogPage, logPageSize],
    enabled: selectedClassIds.length > 0,
    // 翻页与换筛选期间保留上一页数据：列表不清空、不闪烁。
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams({
        classIds: selectedClassIds.join(","),
        page: String(requestedLogPage),
        pageSize: String(logPageSize),
      });
      if (logAction) params.set("action", logAction);
      if (logQueryKeyword) params.set("q", logQueryKeyword);
      return apiRequest<LogsPayload>(`/api/teacher/training/logs?${params.toString()}`);
    },
  });

  const classes = classesQuery.data?.classes ?? [];
  const classNameOf = (classId: number) => classes.find((item) => item.id === classId)?.name ?? `班级 ${classId}`;
  const selectedClassNames = classes.filter((item) => selectedClassIds.includes(item.id)).map((item) => item.name);
  const catalog = catalogQuery.data;
  const modules = catalog?.modules ?? [];
  const activeProjects = useMemo(
    () => modules.find((module) => module.key === activeModule)?.projects ?? [],
    [modules, activeModule],
  );

  useEffect(() => {
    if (initialized.current || classes.length === 0) return;
    initialized.current = true;
    const valid = requestedClassIds.filter((id) => classes.some((item) => item.id === id));
    const next = valid.length ? valid : [classes[0].id];
    setSelectedClassIds(next);
    // 地址栏没写班级或写的是无效班级时补上，刷新后才不会跳回默认班。
    if (next.join(",") !== requestedClassIds.join(",")) writeClassParam(next);
  }, [classes, requestedClassIds, writeClassParam]);

  /** 切换班级选择并同步地址栏。 */
  const applySelection = useCallback(
    (next: number[]) => {
      setSelectedClassIds(next);
      writeClassParam(next);
    },
    [writeClassParam],
  );

  useEffect(() => {
    setSelectedProjects([]);
  }, [activeModule]);

  useEffect(() => {
    const remote = settingsQuery.data;
    if (!remote) return;
    const snapshots = serverSnapshots.current;
    setLocalSettings((current) => {
      const next = { ...current };
      for (const [key, saved] of Object.entries(remote)) {
        const classId = Number(key);
        const local = current[classId];
        const before = snapshots[classId];
        // 本地无内容、本地与上一份服务端快照一致（没有未保存修改）或本地已与服务端一致时跟随服务端刷新；
        // 本地存在未保存编辑时保留本地内容，避免刷新回填覆盖正在编辑的表单。
        const untouched = !local || (before !== undefined && stableStringify(local) === stableStringify(before));
        if (untouched || stableStringify(local) === stableStringify(saved)) next[classId] = saved;
      }
      return next;
    });
    serverSnapshots.current = { ...snapshots, ...remote };
  }, [settingsQuery.data]);

  /**
   * 待保存的班级：本地设置确实偏离了服务端快照才算，改动只会落在当前写入范围内，
   * 因此保存范围天然跟随 scope，未改动的班级不会被提交、也不会写审计日志。
   */
  const dirtyClassIds = useMemo(() => {
    const remote = settingsQuery.data;
    if (!remote) return [];
    return selectedClassIds.filter((classId) => {
      const local = localSettings[classId];
      const saved = remote[classId];
      if (!local || !saved) return false;
      return stableStringify(local) !== stableStringify(saved);
    });
  }, [localSettings, selectedClassIds, settingsQuery.data]);
  const dirty = dirtyClassIds.length > 0;
  /** 未保存改动的条数：按叶子逐项比较，和 dirtyClassIds 同一口径。 */
  const changeCount = useMemo(
    () =>
      dirtyClassIds.reduce(
        (sum, classId) => sum + diffCount(localSettings[classId], settingsQuery.data?.[classId]),
        0,
      ),
    [dirtyClassIds, localSettings, settingsQuery.data],
  );

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      settings: Record<number, TrainingSettings>;
      classIds: number[];
      /** 保存前的服务端快照：撤销时原样再提交一次。 */
      previous?: Record<number, TrainingSettings>;
    }) => {
      const results = await Promise.allSettled(
        payload.classIds.map(async (classId) => {
          const settings = payload.settings[classId];
          if (!settings) throw new Error("缺少该班级的设置");
          const response = await apiRequest<ClassSettingsPayload>("/api/teacher/training/settings", {
            method: "PUT",
            body: JSON.stringify({ classId, settings }),
          });
          return { classId, settings: response.settings };
        }),
      );
      const failed: Array<{ classId: number; reason: string }> = [];
      const saved: Record<number, TrainingSettings> = {};
      results.forEach((result, index) => {
        if (result.status === "fulfilled") saved[result.value.classId] = result.value.settings;
        else failed.push({ classId: payload.classIds[index], reason: describeApiError(result.reason, "保存失败") });
      });
      return { failed, saved };
    },
    onSuccess: ({ failed, saved }, payload) => {
      // 回写服务端实际保存的设置（新的 updatedAt / 归一化字段 / handoffModeExplicit）：
      // 本地与服务端快照对齐后才会清掉「未保存改动」，否则自动保存会反复重发形成循环。
      if (Object.keys(saved).length) {
        serverSnapshots.current = { ...serverSnapshots.current, ...saved };
        setLocalSettings((current) => reconcileSavedSettings(current, payload.settings, saved));
        queryClient.setQueriesData<Record<number, TrainingSettings>>({ queryKey: ["tp-settings"] }, (old) =>
          old ? { ...old, ...saved } : old,
        );
      }
      if (failed.length) {
        const text = `保存失败：${failed
          .map((item) => `${classNameOf(item.classId)}（${item.reason}）`)
          .join("；")}。本次修改未生效，可修正后点「保存并发布」重试。`;
        setSaveError(text);
        showNotice(text, "error");
        return;
      }
      setSaveError(null);
      // 回显服务端实际保存的值：设置会影响目录、成绩与学生端外壳，相关查询一并失效刷新。
      void queryClient.invalidateQueries({ queryKey: ["tp-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["tp-scores"] });
      void queryClient.invalidateQueries({ queryKey: ["tp-catalog"] });
      void queryClient.invalidateQueries({ queryKey: ["tp-logs"] });
      void queryClient.invalidateQueries({ queryKey: ["shell-classes"] });
      const previous = payload.previous;
      // 撤销：把保存前的快照原样再提交一次；本地先回到上一版，避免自动保存把撤销掉的改动又写出去。
      pushToast({
        tone: "success",
        text: "已保存",
        undo: previous
          ? () => {
              setLocalSettings((current) => {
                const next = { ...current };
                payload.classIds.forEach((classId) => {
                  if (previous[classId]) next[classId] = cloneSettings(previous[classId]);
                });
                return next;
              });
              saveMutation.mutate({ settings: previous, classIds: payload.classIds });
              pushToast({ tone: "success", text: "已撤销到上一版" });
            }
          : undefined,
      });
    },
  });

  const invalidByClass = useMemo(() => {
    const map = new Map<number, string[]>();
    selectedClassIds.forEach((classId) => {
      const reasons = invalidReasons(localSettings[classId]);
      if (reasons.length) map.set(classId, reasons);
    });
    return map;
  }, [localSettings, selectedClassIds]);
  const weightsValid = selectedClassIds.length > 0 && invalidByClass.size === 0;
  const dirtyValid = dirty && dirtyClassIds.every((classId) => !invalidByClass.has(classId));

  const saveNow = () => {
    // 留一份保存前的服务端快照，撤销时原样再提交一次。
    const remote = settingsQuery.data;
    const previous: Record<number, TrainingSettings> = {};
    dirtyClassIds.forEach((classId) => {
      const saved = remote?.[classId];
      if (saved) previous[classId] = cloneSettings(saved);
    });
    saveMutation.mutate({ settings: localSettings, classIds: dirtyClassIds, previous });
  };

  useEffect(() => {
    // 自动保存前先过校验：权重合计不为 100% 时服务端会返回 400，不能把非法设置写出去。
    // 保存失败后不再自动重试，避免同一个错误被反复提交；修正后或手动点「保存并发布」再发。
    // 保存进行中不叠发第二次：请求回来并完成本地对账后再判断是否还有新改动。
    if (!dirtyValid || saveError || saveMutation.isPending) return;
    const timer = window.setTimeout(saveNow, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localSettings, dirtyClassIds, dirtyValid, saveError, saveMutation.isPending]);

  /** 「保存并发布」不可点的理由：空串表示可点；顶部按钮的 title 与读屏描述共用这段文案。 */
  const saveBlockedReason = saveMutation.isPending
    ? "正在保存，请稍候"
    : selectedClassIds.length === 0
      ? "请先选择班级"
      : !dirty
        ? "没有未保存的修改"
        : dirtyValid
          ? ""
          : "权重合计须为 100%，修正后才能发布";

  /** 放弃修改：本地回到服务端快照；不可恢复，走一次二次确认。 */
  const discardChanges = () => {
    if (settingsQuery.data) setLocalSettings(settingsQuery.data);
    setSaveError(null);
    showNotice("已放弃未保存的修改");
  };

  const requestDiscard = () => {
    if (!dirty) return;
    setConfirm({
      title: "放弃未保存的修改",
      detail: `当前有 ${changeCount} 处修改尚未保存（涉及 ${dirtyClassIds.length} 个班级），放弃后无法恢复。`,
      run: discardChanges,
    });
  };

  // 步骤条当前态：随滚动把当前可视区块对应的步骤标成 aria-current，锚点跳转照旧。
  const pageReady = !classesQuery.isLoading && !catalogQuery.isLoading && !classesQuery.isError && !catalogQuery.isError;
  useEffect(() => {
    if (!pageReady) return;
    const scroller = pageRef.current?.closest(".v9-content");
    // 窄屏外壳回到整页滚动时内容区不再是滚动容器，改用视口做参照。
    const root = scroller instanceof HTMLElement && scroller.scrollHeight > scroller.clientHeight ? scroller : null;
    const sections = stepIds
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section !== null);
    if (sections.length === 0) return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        const next = stepIds.find((id) => visible.has(id));
        if (next) setCurrentStep(next);
      },
      // 只看滚动区中间的一条带：同一时刻基本只有一个区块落在带内。
      { root, rootMargin: "-20% 0px -60% 0px" },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [pageReady]);

  /** 写入范围：默认全部已选班级，可切到仅首个班级。 */
  const targetClassIds = scope === "first" ? selectedClassIds.slice(0, 1) : selectedClassIds;

  const applyToClasses = (
    classIds: number[],
    updater: (settings: TrainingSettings, classId: number) => TrainingSettings,
  ) => {
    setLocalSettings((previous) => {
      const next = { ...previous };
      classIds.forEach((classId) => {
        const current = previous[classId];
        if (!current) return;
        next[classId] = updater(cloneSettings(current), classId);
      });
      return next;
    });
    // 新一轮修改会重新放行自动保存（上一轮失败后不再自动重试）。
    setSaveError(null);
  };

  const applyToSelected = (updater: (settings: TrainingSettings, classId: number) => TrainingSettings) =>
    applyToClasses(targetClassIds, updater);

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
      const cleaned = cleanProjectSetting(merged);
      if (cleaned) module.projects[key] = cleaned;
      else delete module.projects[key];
      return settings;
    });
  };

  const patchSelectedProjects = (patch: Partial<TrainingProjectSetting>) => {
    if (selectedProjects.length === 0) {
      showNotice("请先勾选要设置的项目，或点全选", "error");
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
        const cleaned = cleanProjectSetting(merged);
        if (cleaned) module.projects[key] = cleaned;
        else delete module.projects[key];
      });
      return settings;
    });
  };

  const patchModule = (
    patch: Partial<TrainingSettings["modules"][TrainingModuleKey]>,
    classIds: number[] = targetClassIds,
  ) => {
    applyToClasses(classIds, (settings) => {
      settings.modules[activeModule] = { ...settings.modules[activeModule], ...patch };
      return settings;
    });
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
    showNotice(
      `岗位接力模式已设为「${handoffModeLabels[mode].title}」（${
        scope === "first" ? "仅首个班级" : "全部已选班级"
      }），发布后生效。`,
    );
  };

  /** 案例资料复制开关：关闭后学生端右侧资料面板不能选中/复制。 */
  const setAllowMaterialCopy = (allowed: boolean) => {
    applyToSelected((settings) => {
      settings.allowMaterialCopy = allowed;
      return settings;
    });
    showNotice(
      `案例资料复制已${allowed ? "允许" : "禁止"}（${scope === "first" ? "仅首个班级" : "全部已选班级"}），发布后生效。`,
    );
  };

  /** 学生有效成绩口径：同一节点多次办结时按首次 / 平均 / 最高取分。 */
  const setEffectiveScoreMode = (mode: TrainingEffectiveScoreMode) => {
    applyToSelected((settings) => {
      settings.effectiveScoreMode = mode;
      return settings;
    });
    showNotice(
      `学生有效成绩口径已设为「${effectiveScoreModeLabels[mode].title}」（${
        scope === "first" ? "仅首个班级" : "全部已选班级"
      }），发布后生效。`,
    );
  };

  /**
   * 三套案例开放范围（累计口径）：教学恒开；开练习即教学 + 练习；开考试即三套全开；
   * 关练习连带关考试，关考试只关考试。未开放套次在学生端置灰、写操作一律拒绝。
   */
  const openCases = localSettings[selectedClassIds[0]]?.openCases ?? [1];
  const openCasesMixed = !selectedClassIds.every(
    (classId) => (localSettings[classId]?.openCases ?? [1]).join() === openCases.join(),
  );
  const setOpenCases = (next: TrainingCaseNo[], notice: string) => {
    applyToSelected((settings) => {
      settings.openCases = next;
      return settings;
    });
    showNotice(notice);
  };
  const togglePracticeCase = (open: boolean) => {
    if (open) {
      setOpenCases([1, 2], "已同时开放教学与练习案例");
      return;
    }
    setOpenCases(
      [1],
      openCases.includes(3) ? "练习案例关闭后，考试案例已一并关闭" : "已关闭练习案例，只保留教学案例",
    );
  };
  const toggleExamCase = (open: boolean) => {
    if (open) {
      setOpenCases(
        [1, 2, 3],
        openCases.includes(2) ? "已开放考试案例，三套案例全部开放" : "已同时开放三套案例（教学、练习与考试）",
      );
      return;
    }
    setOpenCases([1, 2], "已关闭考试案例，教学与练习案例保持开放");
  };

  /** 成绩构成：教学与仿真占比合计恒为 100，另一项自动补足。 */
  const setScoreWeight = (part: "teaching" | "simulation", value: number) => {
    const next = Math.max(0, Math.min(100, Math.round(value)));
    applyToSelected((settings) => {
      settings.scoreWeights = {
        teaching: part === "teaching" ? next : 100 - next,
        simulation: part === "simulation" ? next : 100 - next,
      };
      return settings;
    });
  };

  const handoffMode = localSettings[selectedClassIds[0]]?.handoffMode ?? "teacher";
  const handoffMixed = !selectedClassIds.every(
    (classId) => (localSettings[classId]?.handoffMode ?? "teacher") === handoffMode,
  );
  const allowMaterialCopy = localSettings[selectedClassIds[0]]?.allowMaterialCopy ?? true;
  const materialCopyMixed = !selectedClassIds.every(
    (classId) => (localSettings[classId]?.allowMaterialCopy ?? true) === allowMaterialCopy,
  );
  const effectiveScoreMode = localSettings[selectedClassIds[0]]?.effectiveScoreMode ?? "first";
  const effectiveScoreModeMixed = !selectedClassIds.every(
    (classId) => (localSettings[classId]?.effectiveScoreMode ?? "first") === effectiveScoreMode,
  );
  const activeEnabledTri = triOf(
    selectedClassIds.map((classId) => localSettings[classId]?.modules[activeModule].enabled ?? true),
  );

  const caseWeightSum = activeModuleSetting?.caseWeights.reduce((sum, item) => sum + item, 0) ?? 0;
  const caseOverrideCount = Object.values(activeModuleSetting?.projects ?? {}).filter((item) => item.caseNo !== undefined).length;
  const moduleWeightSum =
    moduleKeys.reduce((sum, key) => sum + (localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0), 0) || 0;
  const teachingWeight = localSettings[selectedClassIds[0]]?.scoreWeights.teaching ?? 70;
  const simulationWeight = localSettings[selectedClassIds[0]]?.scoreWeights.simulation ?? 30;
  const scoreWeightSum = teachingWeight + simulationWeight;

  /**
   * 切换班级选择：有改动先落盘再切，权重不合法没法落盘时先确认，
   * 避免切换选择时静默丢弃未保存的权重修改。
   */
  const requestSelection = (next: number[]) => {
    if (!dirty) {
      applySelection(next);
      return;
    }
    if (dirtyValid) {
      saveNow();
      applySelection(next);
      return;
    }
    setPendingSelection(next);
  };

  const toggleClass = (classId: number) => {
    requestSelection(
      selectedClassIds.includes(classId)
        ? selectedClassIds.filter((id) => id !== classId)
        : [...selectedClassIds, classId],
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

  /** 项目套次下拉三态：显式锁定的套次 / 「follow」跟随默认 / null 多班不一致。 */
  const projectCaseTri = (projectId: number): TrainingCaseNo | "follow" | null => {
    const values = selectedClassIds.map(
      (classId) => projectSettingOf(localSettings[classId], activeModule, projectId)?.caseNo ?? "follow",
    );
    if (!values.length) return "follow";
    return values.every((value) => value === values[0]) ? values[0] : null;
  };

  const projectFeedbackTri = (projectId: number) => {
    const values = selectedClassIds.map(
      (classId) => resolvedProject(localSettings[classId], activeModule, projectId).feedback ?? "reason",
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

  /** 成绩单与指标都由服务端按统一口径算好，前端只渲染。 */
  const mergedStudents = scoresQuery.data?.students ?? [];
  const metrics = scoresQuery.data?.metrics;
  const distinctPassLines = [...new Set((scoresQuery.data?.classes ?? []).map((item) => item.passLine))];
  const passLineLabel =
    distinctPassLines.length === 1
      ? `及格线 ${distinctPassLines[0]}`
      : distinctPassLines.length > 1
        ? "各班及格线不同"
        : "未选班级";

  const exportScores = () => {
    const header = ["学号", "姓名", "班级", "柜面业务", "支付结算", "信贷业务", "国际结算", "课程总评", "等级", "及格线"];
    const rows = mergedStudents.map((student) => [
      student.studentId,
      student.name,
      student.className,
      ...moduleKeys.map((key) => moduleScoreText(student.scores.modules.find((item) => item.moduleKey === key))),
      student.scored ? String(student.scores.overall) : "缺考",
      student.scored ? (student.scores.grade ?? "—") : "缺考",
      student.passLine,
    ]);
    downloadCsv(exportFileName(selectedClassNames, "实训成绩单"), [header, ...rows]);
  };

  const visibleLogs = logsQuery.data?.items ?? [];
  const logActions = logsQuery.data?.actions ?? [];
  const logTotal = logsQuery.data?.total ?? 0;
  const logTotalPages = Math.max(1, Math.ceil(logTotal / logPageSize));
  // 页码以服务端返回为准（越界时服务端停在最后一页）；翻页途中数据还是上一页的，指示也停在上一页。
  const logPage = logsQuery.data?.page ?? requestedLogPage;
  const logPageNumbers = Array.from({ length: logTotalPages }, (_, index) => index + 1).filter(
    (number) => logTotalPages <= 7 || number === 1 || number === logTotalPages || Math.abs(number - logPage) <= 1,
  );

  /** 导出不受分页影响：按当前筛选一次取全部匹配记录。 */
  const exportLogs = async () => {
    const params = new URLSearchParams({
      classIds: selectedClassIds.join(","),
      page: "1",
      pageSize: String(LOG_EXPORT_PAGE_SIZE),
    });
    if (logAction) params.set("action", logAction);
    if (logQueryKeyword) params.set("q", logQueryKeyword);
    try {
      const all = await apiRequest<LogsPayload>(`/api/teacher/training/logs?${params.toString()}`);
      const header = ["时间", "操作人", "动作", "详情", "班级"];
      const rows = all.items.map((log) => [
        new Date(log.at).toLocaleString("zh-CN", { hour12: false }),
        log.actorName,
        log.action,
        log.detail ?? "",
        log.classId === undefined ? "" : classNameOf(log.classId),
      ]);
      downloadCsv(
        exportFileName(selectedClassNames, "操作日志", [logAction, logKeyword.trim()].filter(Boolean).join("-")),
        [header, ...rows],
      );
    } catch (error) {
      showNotice(describeApiError(error, "导出日志失败"), "error");
    }
  };

  const totalStudents = classes
    .filter((item) => selectedClassIds.includes(item.id))
    .reduce((sum, item) => sum + item.studentCount, 0);

  const shell = (children: ReactNode) => (
    <V9Shell sub="教师工作台" nav={teacherNav} leftPill={classroomPill} rightPill={reviewPill}>
      {children}
    </V9Shell>
  );

  if (classesQuery.isLoading || catalogQuery.isLoading) {
    return shell(<TeacherLoading icon={<ClipboardList />} text="正在加载实训设置..." />);
  }

  if (classesQuery.isError || catalogQuery.isError) {
    return shell(
      <div className="t9-error">
        <QueryError
          className="v9-alert is-danger"
          buttonClassName="v9-btn is-sm"
          message={describeApiError(classesQuery.error ?? catalogQuery.error, "实训设置加载失败")}
          onRetry={() => {
            void classesQuery.refetch();
            void catalogQuery.refetch();
          }}
        />
      </div>,
    );
  }

  // 页头只留「还没存上」的状态：保存成功的回执与撤销交给右下角 toast。
  const saveStateText = saveMutation.isPending
    ? "保存中…"
    : saveError
      ? "保存失败 · 可修正后重新发布"
      : dirty
        ? dirtyValid
          ? "有修改，即将自动保存…"
          : "有未保存的修改：权重合计须为 100%"
        : null;
  // 没有未保存的修改时按钮显示「已保存」：自动保存已经生效，按钮不再让人以为还有改动没存。
  const savedIdle = !dirty && !saveMutation.isPending && !saveError && selectedClassIds.length > 0;

  return shell(
    <div ref={pageRef} className={selectedClassIds.length === 0 ? "tp-page is-empty" : "tp-page"}>
      <TeacherCrumbs
        items={[
          { label: "工作台", to: "/teacher" },
          { label: "实训设置", to: "/teacher/training" },
          {
            label:
              selectedClassNames.length === 0
                ? "未选班级"
                : selectedClassNames.length === 1
                  ? selectedClassNames[0]
                  : `${selectedClassNames[0]}等 ${selectedClassNames.length} 个班`,
          },
        ]}
      />
      <TeacherHead
        title="实训设置"
        description="选中班级 → 勾选项目 → 设置开放权限与案例，修改即时保存并下发到学生端。"
        actions={
          <>
            {saveStateText ? (
              <span className={saveError ? "tp-save-state is-error" : "tp-save-state is-dirty"} aria-live="polite">
                {saveStateText}
              </span>
            ) : null}
            {dirty ? (
              <>
                <span className="tp-dirty-count">{changeCount} 处改动未保存</span>
                <button type="button" className="v9-btn is-sm" onClick={requestDiscard}>
                  放弃修改
                </button>
              </>
            ) : null}
            {saveBlockedReason ? (
              <span id="tp-save-hint" className="tp-sr-only">
                {saveBlockedReason}
              </span>
            ) : null}
            <button
              type="button"
              className={savedIdle ? "v9-btn" : "v9-btn is-primary"}
              onClick={saveNow}
              disabled={saveBlockedReason !== ""}
              title={saveBlockedReason || undefined}
              aria-describedby={saveBlockedReason ? "tp-save-hint" : undefined}
            >
              {saveMutation.isPending ? "保存中…" : savedIdle ? "已保存" : "保存并发布"}
            </button>
          </>
        }
      />

      <nav className="tp-steps" aria-label="实训设置步骤">
        <a href="#tp-step-class" className={currentStep === "tp-step-class" ? "is-current" : undefined} aria-current={currentStep === "tp-step-class" ? "step" : undefined}>
          01 设置对象<span>{selectedClassIds.length} 班</span>
        </a>
        <a href="#tp-step-settings" className={currentStep === "tp-step-settings" ? "is-current" : undefined} aria-current={currentStep === "tp-step-settings" ? "step" : undefined}>
          02 设置权限与案例<span>开放 {openCount}</span>
        </a>
        <a href="#tp-step-projects" className={currentStep === "tp-step-projects" ? "is-current" : undefined} aria-current={currentStep === "tp-step-projects" ? "step" : undefined}>
          03 选择项目<span>{activeProjects.length} 项</span>
        </a>
        <a href="#tp-step-scores" className={currentStep === "tp-step-scores" ? "is-current" : undefined} aria-current={currentStep === "tp-step-scores" ? "step" : undefined}>
          04 成绩与日志
        </a>
      </nav>

      <TeacherToasts toasts={toasts} onDismiss={dismissToast} />

      <section className="v9-card" id="tp-step-class">
        <div className="v9-hd">
          <div className="v9-tile is-blue">
            <Users />
          </div>
          <b>01 设置对象</b>
        </div>
        <p className="tp-desc">多选班级后，后续设置默认同时写入所有已选班级；需要只改一个班时切换写入范围。</p>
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
            onClick={() =>
              requestSelection(selectedClassIds.length === classes.length ? [] : classes.map((item) => item.id))
            }
          >
            {selectedClassIds.length === classes.length ? "取消全选" : "全部班级"}
          </button>
        </div>
        <p className="tp-class-summary">
          <Users size={14} /> 已选 {selectedClassIds.length} 班 · {totalStudents} 人
          {selectedClassIds.length === 0 ? " · 请先选择班级：下方的模块、权限、权重与成绩单要选定班级后才能设置" : ""}
        </p>
        {selectedClassIds.length > 1 ? (
          <div className="tp-scope">
            <span>写入范围</span>
            <div className="tp-scope-tabs">
              <button className={scope === "all" ? "is-active" : ""} onClick={() => setScope("all")}>
                全部已选班级（{selectedClassIds.length}）
              </button>
              <button className={scope === "first" ? "is-active" : ""} onClick={() => setScope("first")}>
                仅首个班级（{classNameOf(selectedClassIds[0])}）
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="v9-card" id="tp-step-settings">
        <div className="v9-hd">
          <div className="v9-tile is-yellow">
            <SlidersHorizontal />
          </div>
          <b>02 案例与权重</b>
        </div>
        <p className="tp-desc">案例包与权重按模块独立生效；权重合计须为 100%。</p>

        {selectedClassIds.length > 1 ? (
          <p className="tp-mixed-note">
            当前写入范围：{scope === "all" ? "全部已选班级" : "仅首个班级"}；下方滑块显示首个班级的值。
          </p>
        ) : null}

        <div className="tp-weight-block">
          <h3>启用三套案例 · 学生端可进入的案例套次</h3>
          <p className="tp-open-note">
            教学案例默认开放且不可关闭；开放练习案例会同时开放教学与练习案例；开放考试案例会同时开放三套案例。
            未开放的套次在学生端置灰、点击只给提示，学生已有的练习 / 考试记录与成绩保留。
            没有单独锁定套次的项目按第一个已开放的套次进入。
          </p>
          {openCasesMixed ? (
            <p className="tp-mixed-note">各班开放范围不一致：点选任一开关会按当前写入范围生效。</p>
          ) : null}
          <div className="tp-case-cards">
            <button
              className="tp-case is-active"
              role="switch"
              aria-checked
              disabled
              title="教学案例默认开放，不可关闭"
            >
              <span>{caseLabels[1]}</span>
              <small>默认开放 · 提示与重置开放</small>
              <em>已开放</em>
            </button>
            <button
              className={openCases.includes(2) ? "tp-case is-active" : "tp-case"}
              role="switch"
              aria-checked={openCases.includes(2)}
              disabled={selectedClassIds.length === 0}
              title={selectedClassIds.length === 0 ? "请先选择班级" : undefined}
              onClick={() => togglePracticeCase(!openCases.includes(2))}
            >
              <span>{caseLabels[2]}</span>
              <small>独立练习 · 开放后同时开放教学与练习案例</small>
              <em>{openCases.includes(2) ? "已开放" : "未开放"}</em>
            </button>
            <button
              className={openCases.includes(3) ? "tp-case is-active" : "tp-case"}
              role="switch"
              aria-checked={openCases.includes(3)}
              disabled={selectedClassIds.length === 0}
              title={selectedClassIds.length === 0 ? "请先选择班级" : undefined}
              onClick={() => toggleExamCase(!openCases.includes(3))}
            >
              <span>{caseLabels[3]}</span>
              <small>关闭提示与重置 · 开放后三套案例全部开放</small>
              <em>{openCases.includes(3) ? "已开放" : "未开放"}</em>
            </button>
          </div>
        </div>

        <div className="tp-weight-block">
          <h3>岗位接力 · 跨角色环节由谁确认接手</h3>
          {handoffMixed ? (
            <p className="tp-mixed-note">各班接力模式不一致：点选任一模式会按当前写入范围生效。</p>
          ) : null}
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
          <h3>案例资料复制 · 学生能否从右侧资料面板复制</h3>
          {materialCopyMixed ? (
            <p className="tp-mixed-note">各班复制设置不一致：点选任一选项会按当前写入范围生效。</p>
          ) : null}
          <div className="tp-case-cards">
            {[
              { value: true, title: "允许复制", hint: "学生可选中右侧客户资料、凭证要素后手动复制" },
              { value: false, title: "禁止复制", hint: "右侧资料面板禁用文字选择与复制，学生只能对照资料手动录入" },
            ].map((option) => (
              <button
                key={String(option.value)}
                className={allowMaterialCopy === option.value ? "tp-case is-active" : "tp-case"}
                onClick={() => setAllowMaterialCopy(option.value)}
              >
                <span>{option.title}</span>
                <small>{option.hint}</small>
                {allowMaterialCopy === option.value ? <em>正在使用</em> : <em>切换</em>}
              </button>
            ))}
          </div>
        </div>

        <div className="tp-weight-block">
          <h3>模块内三次案例权重（计入模块得分；合计须为 100%）</h3>
          {caseOverrideCount > 0 ? (
            <p className="tp-mixed-note">
              混合态 · 权重不参与：当前模块有 {caseOverrideCount} 个项目单独指定了案例套次，模块分按各项目实际套次汇总。
            </p>
          ) : null}
          <div className="tp-weight-row">
            {[0, 1, 2].map((index) => (
              <label key={index}>
                <span>{caseLabels[(index + 1) as TrainingCaseNo]}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label={`${moduleNames[activeModule]} · ${caseLabels[(index + 1) as TrainingCaseNo]}权重（百分比）`}
                  value={activeModuleSetting?.caseWeights[index] ?? 0}
                  onChange={(event) => setCaseWeights(index, Number(event.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`${moduleNames[activeModule]} · ${caseLabels[(index + 1) as TrainingCaseNo]}权重数值（百分比）`}
                  value={activeModuleSetting?.caseWeights[index] ?? 0}
                  onChange={(event) => setCaseWeights(index, Number(event.target.value))}
                />
              </label>
            ))}
            <strong className={selectedClassIds.length === 0 ? "tp-sum" : caseWeightSum === 100 ? "tp-sum is-ok" : "tp-sum is-bad"}>
              {selectedClassIds.length === 0 ? "未选班级" : `合计 ${caseWeightSum}%`}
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
                  aria-label={`${moduleNames[key]} · 课程总评模块权重（百分比）`}
                  value={localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0}
                  onChange={(event) => setModuleWeight(key, Number(event.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`${moduleNames[key]} · 课程总评模块权重数值（百分比）`}
                  value={localSettings[selectedClassIds[0]]?.moduleWeights[key] ?? 0}
                  onChange={(event) => setModuleWeight(key, Number(event.target.value))}
                />
              </label>
            ))}
            <strong className={selectedClassIds.length === 0 ? "tp-sum" : moduleWeightSum === 100 ? "tp-sum is-ok" : "tp-sum is-bad"}>
              {selectedClassIds.length === 0 ? "未选班级" : `合计 ${moduleWeightSum}%`}
            </strong>
          </div>
          <div className="tp-weight-foot">
            <button
              type="button"
              className="v9-btn is-sm"
              onClick={() =>
                applyToSelected((settings) => {
                  settings.moduleWeights = { counter: 25, pay: 25, credit: 25, itl: 25 };
                  return settings;
                })
              }
            >
              恢复均分
            </button>
            {!weightsValid ? (
              <span className="tp-invalid">
                {selectedClassIds.length === 0
                  ? "请先选择班级"
                  : `${[...invalidByClass.entries()]
                      .map(([classId, reasons]) =>
                        selectedClassIds.length > 1 ? `${classNameOf(classId)}：${reasons.join("、")}` : reasons.join("、"),
                      )
                      .join("；")}，暂不可发布`}
              </span>
            ) : null}
          </div>
        </div>

        <div className="tp-weight-block">
          <h3>实训成绩构成 · 教学与仿真占比</h3>
          <div className="tp-weight-row">
            <label>
              <span>教学得分</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                aria-label="实训成绩构成 · 教学得分占比（百分比）"
                value={teachingWeight}
                onChange={(event) => setScoreWeight("teaching", Number(event.target.value))}
              />
              <input
                type="number"
                min={0}
                max={100}
                aria-label="实训成绩构成 · 教学得分占比数值（百分比）"
                value={teachingWeight}
                onChange={(event) => setScoreWeight("teaching", Number(event.target.value))}
              />
            </label>
            <label>
              <span>仿真得分（只计考核日）</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                aria-label="实训成绩构成 · 仿真得分占比（百分比，仅计考核日）"
                value={simulationWeight}
                onChange={(event) => setScoreWeight("simulation", Number(event.target.value))}
              />
              <input
                type="number"
                min={0}
                max={100}
                aria-label="实训成绩构成 · 仿真得分占比数值（百分比，仅计考核日）"
                value={simulationWeight}
                onChange={(event) => setScoreWeight("simulation", Number(event.target.value))}
              />
            </label>
            <strong className={selectedClassIds.length === 0 ? "tp-sum" : scoreWeightSum === 100 ? "tp-sum is-ok" : "tp-sum is-bad"}>
              {selectedClassIds.length === 0 ? "未选班级" : `合计 ${scoreWeightSum}%`}
            </strong>
          </div>
          {teachingWeight === 0 && simulationWeight === 100 ? (
            <p className="tp-mixed-note">仿真占比 100%：未完成考核日结算的学生没有有效分量，实训总评将显示 0 分。</p>
          ) : null}
          <div className="tp-weight-foot">
            <span className="tp-muted">
              没有证据的分量不计入：学生没有任何办结记录，或没有考核日结算时，对应分量不参与合成。
            </span>
          </div>
        </div>
      </section>

      <section className="v9-card" id="tp-step-projects">
        <div className="v9-hd">
          <div className="v9-tile is-purple">
            <ClipboardList />
          </div>
          <b>03 选择项目</b>
        </div>
        <p className="tp-desc">先选模块，再勾选要批量调整的项目。</p>

        {settingsQuery.isLoading ? <p className="tp-empty">正在加载班级设置…</p> : null}
        {settingsQuery.isError ? (
          <QueryError
            className="v9-alert is-danger"
            buttonClassName="v9-btn is-sm"
            message={describeApiError(settingsQuery.error, "班级设置加载失败")}
            onRetry={() => void settingsQuery.refetch()}
          />
        ) : null}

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
                  {selectedClassIds.length === 0
                    ? "未选班级"
                    : enabledTri === "on"
                      ? "已启用"
                      : enabledTri === "off"
                        ? "已停用"
                        : "部分启用"}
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
              {selectedClassIds.length === 0
                ? "请先选择班级，再设置开放范围"
                : `开放 ${openCount} / ${activeProjects.length} 个项目 · 隐藏 ${hiddenCount} · 禁止操作 ${blockedCount}`}
            </span>
          </div>
          {selectedClassIds.length === 0 ? null : activeEnabledTri === "mixed" ? (
            <div className="tp-mixed-actions">
              <span className="tp-mixed-label">各班启停不一致</span>
              <button className="tp-switch" onClick={() => patchModule({ enabled: true }, selectedClassIds)}>
                <i /> 全部启用
              </button>
              <button className="tp-switch is-off" onClick={() => patchModule({ enabled: false }, selectedClassIds)}>
                <i /> 全部停用
              </button>
              <button
                type="button"
                className="v9-btn is-sm"
                onClick={() =>
                  patchModule({ enabled: !(activeModuleSetting?.enabled ?? true) }, selectedClassIds.slice(0, 1))
                }
              >
                仅首班{activeModuleSetting?.enabled === false ? "启用" : "停用"}
              </button>
            </div>
          ) : (
            <button
              className={activeModuleSetting?.enabled === false ? "tp-switch is-off" : "tp-switch"}
              role="switch"
              aria-checked={activeEnabledTri === "on"}
              onClick={() => patchModule({ enabled: !(activeModuleSetting?.enabled ?? true) })}
            >
              <i />
              {activeModuleSetting?.enabled === false ? "启用模块" : "停用模块"}
            </button>
          )}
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
            <button onClick={() => patchSelectedProjects({ visible: true, operable: true, caseNo: undefined, feedback: "reason", exportAllowed: true })}>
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
              <option value="reason">只给错因</option>
              <option value="full">含答案与解析</option>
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

        <div className="table-wrap tp-table-wrap">
          <table className="data-table tp-table">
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
                const caseLocked = projectSettingOf(localSettings[selectedClassIds[0]], activeModule, project.id)?.caseNo !== undefined;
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
                      <label className="tp-check-hit">
                        <input
                          type="checkbox"
                          aria-label={`选择 ${project.name}`}
                          checked={selectedProjects.includes(project.id)}
                          onChange={() => toggleProject(project.id)}
                        />
                      </label>
                    </td>
                    <td>
                      <b className="tp-project-name">{project.name}</b>
                      <small className="tp-project-meta">{project.chapter} · {project.domain}</small>
                    </td>
                    <td className="tp-muted">{project.nodeCount}</td>
                    <td>
                      <button
                        className={`tp-toggle ${visibleTri === "on" ? "is-on" : visibleTri === "mixed" ? "is-mixed" : ""}`}
                        role="switch"
                        aria-checked={visibleTri === "mixed" ? "mixed" : visibleTri === "on"}
                        onClick={() =>
                          patchProject(project.id, {
                            visible: visibleTri !== "on",
                            ...(visibleTri !== "on" ? { operable: true } : {}),
                          })
                        }
                        title={visibleTri === "mixed" ? "部分班级不同" : undefined}
                        aria-label={`${project.name} 可见`}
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
                          role="switch"
                          aria-checked={operableTri === "mixed" ? "mixed" : operableTri === "on"}
                          onClick={() => patchProject(project.id, { operable: operableTri !== "on" })}
                          title={operableTri === "mixed" ? "部分班级不同" : undefined}
                          aria-label={`${project.name} 可操作`}
                        >
                          <i />
                        </button>
                      )}
                    </td>
                    <td>
                      <select
                        className={caseValue === null ? "tp-select is-mixed" : caseLocked ? "tp-select is-set" : "tp-select"}
                        value={caseValue === null ? "mixed" : String(caseValue)}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (value === "mixed") return;
                          patchProject(project.id, value === "follow" ? { caseNo: undefined } : { caseNo: Number(value) as TrainingCaseNo });
                        }}
                      >
                        {caseValue === null ? <option value="mixed">部分班级不同</option> : null}
                        <option value="follow">
                          跟随默认 · 第 {firstOpenCase(openCases)} 次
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
                        <option value="reason">只给错因</option>
                        <option value="full">含答案与解析</option>
                        <option value="verdict">仅正误</option>
                      </select>
                    </td>
                    <td>
                      <button
                        className={`tp-toggle ${exportValue === true ? "is-on" : exportValue === null ? "is-mixed" : ""}`}
                        role="switch"
                        aria-checked={exportValue === null ? "mixed" : exportValue}
                        onClick={() => patchProject(project.id, { exportAllowed: exportValue !== true })}
                        aria-label={`${project.name} 允许导出`}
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

      <section className="v9-card" id="tp-step-scores">
        <div className="v9-hd">
          <div className="v9-tile is-green">
            <ScrollText />
          </div>
          <b>04 成绩与操作日志</b>
          <span className="t9-hd-end">
            <button type="button" className="v9-btn is-sm" onClick={() => void scoresQuery.refetch()}><RefreshCw />刷新</button>
            <button type="button" className="v9-btn is-sm is-primary" onClick={exportScores} disabled={mergedStudents.length === 0}>
              <Download />导出成绩单
            </button>
          </span>
        </div>
        <p className="tp-desc">节点按扣分制计分（每栏 / 每题 1 分，答错扣 1 分，提示不扣分）；成绩只算布置范围：模块分 = 能力分 × 加权完成度，同名同类型节点只算一次；三次案例按权重加权，未做的案例计 0；仿真只计考核日。</p>

        <div className="tp-score-pref">
          <div className="tp-score-pref-head">
            <b>学生有效成绩口径</b>
            <span>同一节点多次办结时按所选口径计入成绩；未单独设置时默认「首次成绩」，修改后随「保存并发布」生效。</span>
          </div>
          <div className="tp-score-modes" role="group" aria-label="学生有效成绩口径">
            {(["first", "average", "best"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={mode === effectiveScoreMode ? "tp-score-mode is-active" : "tp-score-mode"}
                aria-pressed={mode === effectiveScoreMode}
                disabled={selectedClassIds.length === 0}
                title={selectedClassIds.length === 0 ? "请先选择班级" : effectiveScoreModeLabels[mode].hint}
                onClick={() => setEffectiveScoreMode(mode)}
              >
                <b>{effectiveScoreModeLabels[mode].title}</b>
                <small>{effectiveScoreModeLabels[mode].hint}</small>
              </button>
            ))}
          </div>
          {effectiveScoreModeMixed ? (
            <p className="tp-mixed-note">各班有效成绩口径不一致：点选任一项会按当前写入范围生效。</p>
          ) : null}
        </div>

        <div className="tp-kpis">
          <div><span>参训人数</span><b>{metrics?.students ?? 0}</b></div>
          <div><span>课程平均分（缺考不计入）</span><b>{metrics?.average ?? 0}</b></div>
          <div><span>及格人数（{passLineLabel}）</span><b>{metrics?.passed ?? 0}</b></div>
          <div>
            <span>及格率（及格人数 ÷ 有成绩人数）</span>
            <b>{metrics?.passRate ?? 0}%</b>
          </div>
        </div>

        {scoresQuery.isLoading ? <p className="tp-empty">正在加载成绩…</p> : null}
        {scoresQuery.isError ? (
          <QueryError
            className="v9-alert is-danger"
            buttonClassName="v9-btn is-sm"
            message={describeApiError(scoresQuery.error, "成绩加载失败")}
            onRetry={() => void scoresQuery.refetch()}
          />
        ) : null}

        <div className="table-wrap tp-table-wrap">
          <table className="data-table tp-table tp-score-table">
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
                <tr><td colSpan={9} className="tp-empty">{scoresQuery.isLoading ? "正在加载成绩…" : "暂无成绩数据"}</td></tr>
              ) : (
                mergedStudents.map((student) => (
                  <tr key={student.studentId}>
                    <td>{student.studentId}</td>
                    <td>{student.name}</td>
                    <td className="tp-muted">{student.className}</td>
                    {moduleKeys.map((key) => {
                      const module = student.scores.modules.find((item) => item.moduleKey === key);
                      return (
                        <td
                          key={key}
                          title={`加权完成度 ${module?.completion ?? 0}% · 能力分 ${module?.ability ?? 0} · 检验正确率 ${module?.knowledge ?? 0}%${module?.counted === false ? " · 未计入总评" : ""} · 三次案例按权重加权，未做的案例计 0`}
                        >
                          {moduleScoreText(module)}
                        </td>
                      );
                    })}
                    <td><b>{student.scored ? student.scores.overall : "缺考"}</b></td>
                    <td>{student.scored ? (student.scores.grade ?? "—") : "缺考"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="tp-muted tp-legend">
          缺考＝没有任何办结记录或考核日结算，不计入均分与及格率；未计入＝该模块未启用或没有可见项目。表格、导出与指标同源。
        </p>

        <div className="tp-logs">
          <div className="tp-logs-head">
            <h3>操作日志 · 共 {logTotal} 条</h3>
            <div className="tp-log-tools">
              <input
                value={logKeyword}
                placeholder="筛选操作人、动作或详情"
                aria-label="筛选操作日志：操作人、动作或详情"
                onChange={(event) => applyLogFilter({ keyword: event.target.value })}
              />
              <select value={logAction} onChange={(event) => applyLogFilter({ action: event.target.value })}>
                <option value="">全部动作</option>
                {logActions.map((action) => (
                  <option key={action} value={action}>{action}</option>
                ))}
              </select>
              <button type="button" className="v9-btn is-sm" onClick={() => void exportLogs()} disabled={logTotal === 0}>
                <Download /> 导出日志
              </button>
            </div>
          </div>
          {logsQuery.data?.trimmed ? (
            <p className="tp-muted tp-log-note">
              仅保留最近 {logsQuery.data.limit ?? 5000} 条操作记录，更早的记录已按保留上限自动清理。
            </p>
          ) : null}
          {logsQuery.isLoading ? <p className="tp-empty">正在加载操作日志…</p> : null}
          {logsQuery.isError ? (
            <QueryError
              className="v9-alert is-danger"
              buttonClassName="v9-btn is-sm"
              message={describeApiError(logsQuery.error, "操作日志加载失败")}
              onRetry={() => void logsQuery.refetch()}
            />
          ) : null}
          {visibleLogs.length === 0 ? (
            <p className="tp-empty">{logsQuery.isLoading ? "正在加载操作日志…" : "没有匹配的操作记录"}</p>
          ) : (
            <ul aria-busy={logsQuery.isFetching}>
              {visibleLogs.map((log) => (
                <li key={log.id}>
                  <span>{formatTime(log.at)}</span>
                  <b>{log.actorName}</b>
                  <em>{log.action}</em>
                  <small>{log.detail ?? ""}</small>
                </li>
              ))}
            </ul>
          )}
          {logTotal ? (
            <div className="t9-pager">
              <span className="t9-pager-total">
                共 <b>{logTotal}</b> 条 · 第 <b>{logPage}</b> / {logTotalPages} 页
              </span>
              <label className="t9-pager-size">
                每页
                <select
                  value={logPageSize}
                  aria-label="每页条数"
                  onChange={(event) =>
                    updateLogParams({ size: event.target.value === "10" ? null : event.target.value, page: null })
                  }
                >
                  <option value={10}>10 条</option>
                  <option value={20}>20 条</option>
                </select>
              </label>
              <div className="t9-pager-buttons">
                <button
                  type="button"
                  className="t9-pager-page"
                  disabled={logPage <= 1}
                  aria-label="上一页"
                  onClick={() => updateLogParams({ page: logPage - 1 > 1 ? String(logPage - 1) : null })}
                >
                  <ChevronLeft size={14} />
                </button>
                {logPageNumbers.map((number, index) => (
                  <span key={number} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {index > 0 && number - logPageNumbers[index - 1] > 1 ? <span className="t9-pager-gap">…</span> : null}
                    <button
                      type="button"
                      className={number === logPage ? "t9-pager-page is-active" : "t9-pager-page"}
                      aria-current={number === logPage ? "page" : undefined}
                      aria-label={`第 ${number} 页`}
                      onClick={() => updateLogParams({ page: number > 1 ? String(number) : null })}
                    >
                      {number}
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  className="t9-pager-page"
                  disabled={logPage >= logTotalPages}
                  aria-label="下一页"
                  onClick={() => updateLogParams({ page: String(logPage + 1) })}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <footer className="tp-foot">
        <ClipboardList size={14} /> 实训设置即时保存 · 学生端刷新后按新设置生效
        {weightsValid ? <CheckCircle2 size={14} className="tp-ok" /> : null}
      </footer>

      {/* 吸底保存条：页面很长，滚到下方时不用回到页头就能保存或取消。 */}
      {dirty ? (
        <div className="tp-savebar" role="region" aria-label="未保存的修改">
          <span className="tp-savebar-info">
            <b>{changeCount}</b> 处改动未保存 · {dirtyClassIds.length} 个班级
            {!dirtyValid ? " · 权重合计须为 100% 才能发布" : ""}
          </span>
          <div className="tp-savebar-actions">
            <button type="button" className="v9-btn" onClick={requestDiscard}>
              取消
            </button>
            <button
              type="button"
              className="v9-btn is-primary"
              onClick={saveNow}
              disabled={saveBlockedReason !== ""}
              title={saveBlockedReason || undefined}
            >
              保存并发布
            </button>
          </div>
        </div>
      ) : null}

      {/* 确认弹层挂到 body：外壳内容区自带层叠上下文，留在里面会被顶栏与底部药丸压住。 */}
      {confirm ? createPortal(
        <Modal
          eyebrow="CONFIRM"
          title={confirm.title}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                取消
              </Button>
              <Button
                onClick={() => {
                  const run = confirm.run;
                  setConfirm(null);
                  run();
                }}
              >
                确认
              </Button>
            </>
          }
        >
          <p className="tp-confirm-text">{confirm.detail}</p>
        </Modal>,
        document.body,
      ) : null}

      {pendingSelection ? createPortal(
        <Modal
          eyebrow="UNSAVED CHANGES"
          title="有未保存的修改"
          onClose={() => setPendingSelection(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPendingSelection(null)}>
                留在本页保存
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const next = pendingSelection;
                  setPendingSelection(null);
                  // 权重不合法无法落盘：确认后放弃本地改动，回到服务端快照再切换班级。
                  if (settingsQuery.data) setLocalSettings(settingsQuery.data);
                  setSaveError(null);
                  applySelection(next);
                }}
              >
                放弃修改并切换
              </Button>
            </>
          }
        >
          <p className="tp-confirm-text">
            当前有 {dirtyClassIds.length} 个班级的权重修改尚未保存（权重合计须为 100% 才能发布）。切换班级选择会丢弃这些修改。
          </p>
        </Modal>,
        document.body,
      ) : null}
    </div>,
  );
}
