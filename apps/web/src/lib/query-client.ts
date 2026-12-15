import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      // 页面切到后台就不再轮询：标签页不可见时定时器照常跑，白白占着连接与后端。
      refetchIntervalInBackground: false,
      staleTime: 15_000,
    },
  },
});
