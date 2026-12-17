import { useQuery } from "@tanstack/react-query";
import type { ClassroomState, TrainingHandoff, TrainingHandoffMode, TrainingProgressView } from "@smartbank/domain";
import { apiRequest } from "../../lib/api";

export interface TrainingOverview {
  scores: TrainingProgressView;
  rank: { rank: number | null; classSize: number };
  handoffs: { handoffs: TrainingHandoff[]; currentRole: string; handoffMode: TrainingHandoffMode };
  classroom: ClassroomState | null;
}

export const trainingOverviewKey = ["training-overview"] as const;

/** 学生端首屏聚合数据的同步间隔：教师广播、注入事件与课堂冻结约 5 秒内同步到学生端。 */
export const TRAINING_OVERVIEW_SYNC_MS = 5_000;

/** 首屏聚合数据：外壳、实训中心、实训页、成绩复盘共用同一份缓存，避免同一组数据各取一次。 */
export function useTrainingOverview(enabled = true, refetchInterval?: number) {
  return useQuery({
    queryKey: trainingOverviewKey,
    queryFn: () => apiRequest<TrainingOverview>("/api/training/overview"),
    enabled,
    staleTime: TRAINING_OVERVIEW_SYNC_MS,
    refetchInterval,
  });
}
