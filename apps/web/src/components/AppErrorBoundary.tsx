import { Component, Fragment, type ErrorInfo, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

interface Props {
  children: ReactNode;
  /** 出错的区域名：让用户知道是哪一块出了错，其他页面仍然可用。 */
  area?: string;
  /** 「返回工作台」的落点；不传就只给重新加载。 */
  home?: string;
  homeLabel?: string;
}

interface State {
  failed: boolean;
  message: string;
  attempt: number;
}

/**
 * 渲染兜底：页面（含 3D 场景）抛错时退回到这个页面，而不是整屏白屏。
 * 路由级边界（RouteErrorBoundary）还会给出「重试当前页」与「返回工作台」，
 * 避免 3D 场景或某个教师页抛错时整站退回到同一张错误页。
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, message: "", attempt: 0 };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: error instanceof Error ? error.message : String(error), attempt: 0 };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[smartbank] 页面渲染异常", error, info.componentStack);
  }

  /** 重试当前页：清掉错误态并强制重新挂载子树，路由不变。 */
  retry = () => {
    this.setState((state) => ({ failed: false, message: "", attempt: state.attempt + 1 }));
  };

  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
    const { area, home, homeLabel } = this.props;
    return (
      <div className="app-error" role="alert">
        <h1>{area ? `「${area}」出了点问题` : "页面出了点问题"}</h1>
        <p>
          {home
            ? "其他页面不受影响。可以先重试当前页，或返回工作台继续操作；如果反复出现，请把下面的信息发给管理员。"
            : "刷新通常就能恢复；如果反复出现，请把下面的信息发给管理员。"}
        </p>
        <pre>{this.state.message}</pre>
        <div className="app-error-actions">
          {home ? (
            <button type="button" onClick={this.retry}>
              重试当前页
            </button>
          ) : null}
          {home ? (
            <Link className="app-error-link" to={home}>
              {homeLabel ?? "返回工作台"}
            </Link>
          ) : null}
          <button type="button" className={home ? "is-ghost" : undefined} onClick={() => window.location.reload()}>
            {home ? "重新加载整站" : "重新加载"}
          </button>
        </div>
      </div>
    );
  }
}

/** 路由级边界：换路径即自动复位，出错时只影响当前路由分组。 */
export function RouteErrorBoundary({ area, home, homeLabel, children }: Props) {
  const location = useLocation();
  return (
    <AppErrorBoundary key={location.pathname} area={area} home={home} homeLabel={homeLabel}>
      {children}
    </AppErrorBoundary>
  );
}
