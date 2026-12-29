/** 智云单点登录：从地址栏读取 Token，并在登录后把 Token 从地址栏抹掉。 */
const TOKEN_KEYS = ["token", "TOKEN", "accessToken"] as const;

function readFrom(params: URLSearchParams): string {
  for (const key of TOKEN_KEYS) {
    const value = params.get(key)?.trim();
    if (value) return value;
  }
  return "";
}

/** 兼容 ?token= / ?TOKEN= / ?accessToken=，以及 #token= / #/login?token= 的写法。 */
export function readLoginToken(search: string, hash: string): string {
  const fromQuery = readFrom(new URLSearchParams(search));
  if (fromQuery) return fromQuery;
  const rawHash = hash.replace(/^#/, "");
  if (!rawHash) return "";
  // 先按 #token=abc 解析；再兼容 hash 路由里带查询串的 #/login?token=abc。
  const direct = readFrom(new URLSearchParams(rawHash));
  if (direct) return direct;
  const queryStart = rawHash.indexOf("?");
  return queryStart >= 0 ? readFrom(new URLSearchParams(rawHash.slice(queryStart + 1))) : "";
}

/** 清掉地址栏中的 Token，避免它留在浏览器历史、Referer 或截图里。 */
export function stripLoginTokenFromLocation(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const key of TOKEN_KEYS) url.searchParams.delete(key);
  const rawHash = url.hash.replace(/^#/, "");
  let hashChanged = false;
  if (rawHash) {
    const queryStart = rawHash.indexOf("?");
    if (queryStart >= 0) {
      // #/login?token=abc&x=1 → 只删查询串里的 Token，保留 hash 路径与其余参数。
      const hashPath = rawHash.slice(0, queryStart);
      const hashParams = new URLSearchParams(rawHash.slice(queryStart + 1));
      for (const key of TOKEN_KEYS) {
        if (hashParams.has(key)) {
          hashParams.delete(key);
          hashChanged = true;
        }
      }
      if (hashChanged) {
        const rest = hashParams.toString();
        url.hash = rest ? `#${hashPath}?${rest}` : hashPath ? `#${hashPath}` : "";
      }
    } else {
      const hashParams = new URLSearchParams(rawHash);
      for (const key of TOKEN_KEYS) {
        if (hashParams.has(key)) {
          hashParams.delete(key);
          hashChanged = true;
        }
      }
      if (hashChanged) {
        const rest = hashParams.toString();
        url.hash = rest ? `#${rest}` : "";
      }
    }
  }
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next !== current) {
    try {
      window.history.replaceState(window.history.state, "", next);
    } catch {
      // 受限 iframe 等场景无法改写地址栏时忽略，不影响登录本身。
    }
  }
}
