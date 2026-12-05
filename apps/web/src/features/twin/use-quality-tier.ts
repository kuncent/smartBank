import { useState } from "react";
import type { QualityTier } from "./twin-assets";

function readRenderer(): { gpu: string; tier: QualityTier } {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return { gpu: "WebGL 不可用", tier: "performance" };
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "未知显卡";
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const cores = navigator.hardwareConcurrency ?? 4;
    // 校园机房多为核显 / 软渲染：显式命中即锁定性能档。
    const weakGpu = /Intel|UHD|Iris|HD Graphics|Mali|Adreno|PowerVR|SwiftShader|Basic Render|Radeon.*(Graphics|Vega)|Vega \d/i.test(gpu);
    const strongGpu = /RTX|GTX 16|GTX 20|Radeon RX|Radeon Pro|Apple M[1-9]|Arc A|Quadro/i.test(gpu);
    const unknownGpu = !gpu || gpu === "未知显卡";

    if (weakGpu || memory <= 4 || cores <= 4) return { gpu, tier: "performance" };
    if (strongGpu && memory >= 8 && cores >= 8) return { gpu, tier: "quality" };
    // 无法识别显卡时按无独显机房处理，画质可手动上调。
    if (unknownGpu) return { gpu, tier: "performance" };
    return { gpu, tier: "balanced" };
  } catch {
    return { gpu: "未知显卡", tier: "performance" };
  }
}

const storageKey = "smartbank.twin.quality";

function readSaved(): QualityTier | null {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === "performance" || value === "balanced" || value === "quality") return value;
  } catch {
    // 忽略隐私模式下的存储异常。
  }
  return null;
}

export function useQualityTier() {
  // 同步探测：避免首帧先按均衡档建场景再降档，造成二次编译与卡顿。
  const [initial] = useState(() => ({ detected: readRenderer(), saved: readSaved() }));
  // 核显/软渲染设备忽略历史手动档位，优先保证流畅度；仍可在本页临时上调。
  const weakDevice = initial.detected.tier === "performance";
  const [tier, setTierState] = useState<QualityTier>(
    weakDevice ? "performance" : initial.saved ?? initial.detected.tier,
  );
  const [manual, setManual] = useState(Boolean(initial.saved) && !weakDevice);

  const setTier = (next: QualityTier) => {
    setTierState(next);
    setManual(true);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // 忽略隐私模式下的存储异常。
    }
  };

  // 运行时按实测帧率自动降档：保留自动匹配标记，下次进入直接沿用。
  const setAutoTier = (next: QualityTier) => {
    setTierState(next);
    setManual(false);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // 忽略隐私模式下的存储异常。
    }
  };

  return { tier, setTier, setAutoTier, detected: initial.detected, manual };
}
