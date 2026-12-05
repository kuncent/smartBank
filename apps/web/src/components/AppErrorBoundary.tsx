import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  message: string;
}

/**
 * 全局渲染兜底：任何页面（含 3D 场景）抛错时都退回到这个页面，
 * 而不是整屏白屏。3D 场景出错时用户还能从这里刷新重试。
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[smartbank] 页面渲染异常", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app-error">
        <h1>页面出了点问题</h1>
        <p>刷新通常就能恢复；如果反复出现，请把下面的信息发给管理员。</p>
        <pre>{this.state.message}</pre>
        <button type="button" onClick={() => window.location.reload()}>
          重新加载
        </button>
      </div>
    );
  }
}
