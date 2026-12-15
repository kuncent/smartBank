import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TrainingCatalog, TrainingHandoff } from "@smartbank/domain";
import { Button, EmptyState, Modal } from "../../components/ui";
import { apiRequest, formatTime } from "../../lib/api";
import { TeacherToasts, useTeacherToasts } from "./teacher-shared";

const moduleNames: Record<string, string> = {
  counter: "柜面业务",
  pay: "支付结算",
  credit: "信贷业务",
  itl: "国际结算",
};

type Decision = { handoff: TrainingHandoff; action: "approve" | "reject" };

/**
 * 待接力单处理：教师只能看到并处理所辖班级的接力单（服务端按班级收口）。
 * 同意后学生即可换岗继续办理下一节点；退回则要求学生重新发起。
 * 处理会立刻改变学生流程且无法撤销，因此每个动作都要二次确认，成功后给回执。
 */
export function HandoffQueue({ classNames }: { classNames: Record<number, string> }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<Decision | null>(null);
  const { toasts, pushToast, dismissToast } = useTeacherToasts();

  const handoffsQuery = useQuery({
    queryKey: ["teacher-handoffs"],
    queryFn: () => apiRequest<{ handoffs: TrainingHandoff[] }>("/api/training/handoffs"),
  });
  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    staleTime: 5 * 60_000,
  });

  const decide = useMutation({
    mutationFn: (input: Decision) =>
      apiRequest<{ handoff: TrainingHandoff }>("/api/training/handoff", {
        method: "POST",
        body: JSON.stringify({
          module: input.handoff.moduleKey,
          projectId: input.handoff.projectId,
          nodeIndex: input.handoff.nodeIndex,
          caseNo: input.handoff.caseNo,
          action: input.action,
          ownerKey: input.handoff.userKey,
          comment: input.action === "approve" ? "教师同意接手" : "教师退回",
        }),
      }),
    onSuccess: (_result, input) => {
      setError("");
      setConfirm(null);
      pushToast({
        tone: "success",
        text:
          input.action === "approve"
            ? `已同意接手 ${input.handoff.studentName} 的接力单，学生可换岗继续办理。`
            : `已退回 ${input.handoff.studentName} 的接力单，学生需重新发起。`,
      });
      void queryClient.invalidateQueries({ queryKey: ["teacher-handoffs"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher-training-overview"] });
    },
    onError: (reason) => {
      // 失败原因要露在列表上方：确认弹层先收起，否则错误会被盖住。
      setConfirm(null);
      setError(reason instanceof Error ? reason.message : "处理失败，请稍后重试");
    },
  });

  const projectNameOf = (handoff: TrainingHandoff) =>
    catalogQuery.data?.modules
      .find((module) => module.key === handoff.moduleKey)
      ?.projects.find((project) => project.id === handoff.projectId)?.name ?? `项目 ${handoff.projectId}`;

  const classNameOf = (handoff: TrainingHandoff) =>
    classNames[handoff.classId ?? -1] ?? (handoff.classId ? `班级 ${handoff.classId}` : "未分班");

  if (handoffsQuery.isLoading) return <p className="v9-muted">正在加载待接力单…</p>;
  if (handoffsQuery.isError) {
    return (
      <div className="v9-alert is-danger" role="alert">
        待接力单加载失败，请稍后重试。
        <button type="button" className="v9-btn is-sm" onClick={() => void handoffsQuery.refetch()}>
          重新加载
        </button>
      </div>
    );
  }

  const confirmDialog = confirm
    ? createPortal(
        <Modal
          eyebrow="CONFIRM · 接力单处理"
          title={confirm.action === "approve" ? "确认同意接手" : "确认退回接力单"}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button variant="secondary" disabled={decide.isPending} onClick={() => setConfirm(null)}>
                取消
              </Button>
              <Button
                variant={confirm.action === "approve" ? "primary" : "danger"}
                disabled={decide.isPending}
                onClick={() => decide.mutate(confirm)}
              >
                {decide.isPending ? "处理中..." : confirm.action === "approve" ? "确认同意接手" : "确认退回"}
              </Button>
            </>
          }
        >
          <p className="v9-muted">
            {confirm.handoff.studentName} · {classNameOf(confirm.handoff)} · {moduleNames[confirm.handoff.moduleKey] ?? confirm.handoff.moduleKey} ·{" "}
            {projectNameOf(confirm.handoff)} · 第 {confirm.handoff.nodeIndex + 1} 节点 · 第 {confirm.handoff.caseNo} 套 ·{" "}
            {confirm.handoff.fromRole || "上一岗位"} → {confirm.handoff.toRole}
          </p>
          <p className="v9-muted">
            {confirm.action === "approve"
              ? "同意后学生即可换岗继续办理下一节点。"
              : "退回后学生必须重新发起这单接力。"}
            处理结果会立即生效且无法撤销。
          </p>
        </Modal>,
        document.body,
      )
    : null;

  const handoffs = handoffsQuery.data?.handoffs ?? [];
  if (handoffs.length === 0) {
    return (
      <>
        {confirmDialog}
        <TeacherToasts toasts={toasts} onDismiss={dismissToast} />
        <EmptyState title="没有待处理的接力单" description="学生办结到需要换岗的节点时会在这里出现。" />
      </>
    );
  }

  return (
    <div className="handoff-queue">
      <TeacherToasts toasts={toasts} onDismiss={dismissToast} />
      {confirmDialog}
      {error ? (
        <div className="v9-alert is-danger" role="alert">
          {error}
        </div>
      ) : null}
      <ul>
        {handoffs.map((handoff) => (
          <li key={handoff.id}>
            <div>
              <b>{handoff.studentName}</b>
              <span className="v9-muted">
                {classNameOf(handoff)} · {moduleNames[handoff.moduleKey] ?? handoff.moduleKey} · {projectNameOf(handoff)} · 第{" "}
                {handoff.nodeIndex + 1} 节点 · 第 {handoff.caseNo} 套
              </span>
              <span className="v9-muted">
                {handoff.fromRole || "上一岗位"} → {handoff.toRole} · 发起于 {formatTime(handoff.requestedAt)}
              </span>
            </div>
            <div className="handoff-actions">
              <Button
                variant="secondary"
                size="sm"
                disabled={decide.isPending}
                onClick={() => setConfirm({ handoff, action: "reject" })}
              >
                退回
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={decide.isPending}
                onClick={() => setConfirm({ handoff, action: "approve" })}
              >
                同意接手
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
