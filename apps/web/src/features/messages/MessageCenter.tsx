import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck, Send, X } from "lucide-react";
import type { TrainingCatalog, TrainingModuleKey, TrainingTarget } from "@smartbank/domain";
import { resolveTrainingTarget, trainingTargetHref } from "@smartbank/domain";
import { apiRequest, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useDialogA11y } from "../../components/ui";
import "./message-center.css";

interface MessageItem {
  id: string;
  senderKey: string;
  senderName: string;
  senderRole: string;
  audience: "class" | "teachers";
  targetKey: string | null;
  /** 教师附带的跳转目标；旧消息没有这个字段，按不可点处理。 */
  target: TrainingTarget | null;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  readCount: number;
}

interface MessagesPayload {
  messages: MessageItem[];
  unread: number;
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const MESSAGE_PAGE_SIZE = 50;

interface TeacherClass {
  id: number;
  name: string;
}

const LIST_QUERY_KEY = "messages";

function formatTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (sameDay) return `今天 ${time}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

/**
 * 消息通知中心：占据底部中间的胶囊位，点开是消息列表与发送框。
 * 教师向班级广播，学生向本班教师提问；未读数与最新消息定时刷新在胶囊上。
 */
export function MessageCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [compose, setCompose] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [classId, setClassId] = useState<number | undefined>(undefined);
  // 教师发通知时可选的跳转目标：模块 → 项目 → 节点，三级都选才算目标。
  const [targetModule, setTargetModule] = useState("");
  const [targetProject, setTargetProject] = useState("");
  const [targetNode, setTargetNode] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);

  useDialogA11y(open, () => setOpen(false), panelRef);

  const teacher = user?.role === "teacher" || user?.role === "admin";

  // 消息与目录都不占首屏：先让页面把成绩与课堂渲染出来，稍后再拉；点开面板时立刻放行。
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (armed) return;
    if (open) {
      setArmed(true);
      return;
    }
    const timer = window.setTimeout(() => setArmed(true), 1200);
    return () => window.clearTimeout(timer);
  }, [armed, open]);

  // 目录用于两件事：教师选跳转目标；学生端判断消息里的目标是否仍然有效（失效就不给链接）。
  const catalogQuery = useQuery({
    queryKey: ["training-catalog"],
    queryFn: () => apiRequest<TrainingCatalog>("/api/training/catalog"),
    enabled: Boolean(user) && (armed || open),
    staleTime: 5 * 60_000,
  });
  const targetModules = catalogQuery.data?.modules ?? [];
  const targetProjects = targetModules.find((item) => item.key === targetModule)?.projects ?? [];
  const targetNodes = targetProjects.find((item) => String(item.id) === targetProject)?.nodes ?? [];
  const target = teacher && targetModule && targetProject && targetNode
    ? { moduleKey: targetModule as TrainingModuleKey, projectId: Number(targetProject), nodeIndex: Number(targetNode) }
    : undefined;
  const resetTarget = () => {
    setTargetModule("");
    setTargetProject("");
    setTargetNode("");
  };

  // 教师可能带多个班：班级下拉给出被授权的班级，学生固定在自己班级。
  const classesQuery = useQuery({
    // 与外壳的「班级人数」共用同一个查询键，同一个接口不再各拉一次。
    queryKey: ["shell-classes"],
    queryFn: () => apiRequest<{ classes: TeacherClass[] }>("/api/teacher/training/classes"),
    enabled: Boolean(user) && (armed || open) && teacher,
    staleTime: 5 * 60_000,
  });

  const classes = classesQuery.data?.classes ?? [];
  const activeClassId = teacher ? (classId ?? classes[0]?.id ?? user?.classId) : user?.classId;

  useEffect(() => {
    if (teacher && classId === undefined && classes.length) setClassId(classes[0].id);
  }, [teacher, classId, classes]);

  const messagesQuery = useInfiniteQuery({
    queryKey: [LIST_QUERY_KEY, activeClassId],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), pageSize: String(MESSAGE_PAGE_SIZE) });
      if (activeClassId) params.set("classId", String(activeClassId));
      return apiRequest<MessagesPayload>(`/api/messages?${params.toString()}`);
    },
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    // 教师端班级列表就绪前 activeClassId 会是账号上的 0：此时不发请求，否则每次进页面都会先撞一次 403。
    enabled: Boolean(user) && (armed || open) && activeClassId !== undefined && activeClassId > 0,
    // 面板打开时刷新更勤：课堂上教师发完消息，学生端要尽快看到。
    refetchInterval: open ? 5_000 : 60_000,
  });

  const messages = messagesQuery.data?.pages.flatMap((page) => page.messages) ?? [];
  const unread = messagesQuery.data?.pages[0]?.unread ?? 0;
  const latest = messages[0];

  const sendMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ message: MessageItem }>("/api/messages", {
        method: "POST",
        body: JSON.stringify({ classId: activeClassId, title, body, ...(target ? { target } : {}) }),
      }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      resetTarget();
      setCompose(false);
      void queryClient.invalidateQueries({ queryKey: [LIST_QUERY_KEY] });
    },
  });

  // 发送失败要给出服务端的原因（403 无权发送、400 目标无效或字段校验不过），不能只留一句通用文案。
  const sendErrorText =
    sendMutation.error instanceof ApiError && sendMutation.error.message
      ? `发送失败：${sendMutation.error.message}`
      : "发送失败，请稍后重试。";

  const readMutation = useMutation({
    mutationFn: (id: string) => apiRequest<{ ok: boolean }>(`/api/messages/${id}/read`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [LIST_QUERY_KEY] });
    },
  });

  // 带跳转目标的消息：学生点整条即去对应项目节点，并顺手标为已读；目标失效时不给链接。
  const openTarget = (item: MessageItem, href: string) => {
    if (!item.read) readMutation.mutate(item.id);
    setOpen(false);
    navigate(href);
  };

  // 点开面板时把未读逐条标记已读：读完即清角标，不留手动操作。
  useEffect(() => {
    if (!open) return;
    const pending = messages.filter((item) => !item.read).map((item) => item.id);
    if (!pending.length) return;
    pending.forEach((id) => readMutation.mutate(id));
    // 只在未读集合变化时触发，避免与列表刷新互相追逐。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, messages.map((item) => `${item.id}:${item.read}`).join(",")]);

  // 点在面板与胶囊之外时收起。
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || pillRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const canSend = title.trim().length > 0 && body.trim().length > 0 && activeClassId !== undefined;
  // 发送置灰时给出原因：学生不知道「发送」为什么点不动，标题与内容都得填。
  const sendHint = title.trim().length === 0 ? "请先填写标题" : body.trim().length === 0 ? "请先填写内容" : activeClassId === undefined ? "正在确认班级，请稍后再试" : "";
  const className = useMemo(
    () => classes.find((item) => item.id === activeClassId)?.name ?? user?.className ?? "",
    [classes, activeClassId, user?.className],
  );

  if (!user) return null;

  return (
    <div className="mc-root">
      <button
        type="button"
        ref={pillRef}
        className="v9-statpill is-big is-dock mc-pill"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="v9-ic mc-bell" aria-hidden="true">
          <Bell />
          {unread > 0 ? <i className="mc-badge">{unread > 99 ? "99+" : unread}</i> : null}
        </span>
        <span className="mc-tx">
          <b>消息中心</b>
          <small>{latest ? latest.title : teacher ? "向班级广播通知" : "向本班教师提问"}</small>
        </span>
        <span className="mc-meta">{unread > 0 ? `${unread} 条未读` : "全部已读"}</span>
      </button>

      {open ? (
        <div className="mc-panel" ref={panelRef} role="dialog" aria-label="消息通知中心">
          <header className="mc-head">
            <div>
              <b>消息通知中心</b>
              <span>{className ? `${className} · ` : ""}{teacher ? "向全班广播" : "发给本班教师"}</span>
            </div>
            {teacher && classes.length > 1 ? (
              <select
                className="mc-class"
                value={activeClassId ?? ""}
                onChange={(event) => setClassId(Number(event.target.value))}
                aria-label="选择班级"
              >
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            ) : null}
            <button type="button" className="mc-close" onClick={() => setOpen(false)} aria-label="关闭消息中心">
              <X />
            </button>
          </header>

          <div className="mc-list">
            {messagesQuery.isLoading ? <p className="mc-empty">正在加载消息…</p> : null}
            {messagesQuery.isError ? <p className="mc-empty">消息加载失败，请稍后重试。</p> : null}
            {!messagesQuery.isLoading && !messagesQuery.isError && !messages.length ? (
              <p className="mc-empty">{teacher ? "还没有消息，发一条通知给全班吧。" : "还没有收到消息。"}</p>
            ) : null}
            {messages.map((item) => {
              // 目录里查不到（项目已下架、节点越界）的目标一律退回纯文本，学生端不会出现死链。
              const resolved = resolveTrainingTarget(catalogQuery.data, item.target);
              const href = !teacher && resolved ? trainingTargetHref(resolved) : null;
              return (
                <article
                  key={item.id}
                  className={`mc-item${item.read ? "" : " is-unread"}${href ? " is-link" : ""}`}
                  role={href ? "button" : undefined}
                  tabIndex={href ? 0 : undefined}
                  aria-label={href && resolved ? `${item.title}，去「${resolved.projectName} · ${resolved.nodeName}」办理` : undefined}
                  onClick={href ? () => openTarget(item, href) : undefined}
                  onKeyDown={
                    href
                      ? (event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          openTarget(item, href);
                        }
                      : undefined
                  }
                >
                  <div className="mc-item-head">
                    <span className="mc-sender">
                      {item.senderName}
                      <em>{item.senderRole === "teacher" || item.senderRole === "admin" ? "教师" : "学生"}</em>
                    </span>
                    <span className="mc-time">{formatTime(item.createdAt)}</span>
                  </div>
                  <h4>{item.title}</h4>
                  <p>{item.body}</p>
                  <div className="mc-item-foot">
                    {item.audience === "teachers" ? <span className="mc-tag">学生提问</span> : <span className="mc-tag">全班通知</span>}
                    {resolved ? (
                      <span className="mc-tag is-target">
                        {href ? "去办理" : "目标"}：{resolved.projectName} · 节点 {resolved.nodeIndex + 1} {resolved.nodeName}
                      </span>
                    ) : null}
                    {teacher ? (
                      <span className="mc-read">
                        <CheckCheck aria-hidden="true" /> {item.readCount} 人已读
                      </span>
                    ) : null}
                  </div>
                </article>
              );
            })}
            {messagesQuery.hasNextPage ? (
              <button
                type="button"
                className="mc-more"
                disabled={messagesQuery.isFetchingNextPage}
                onClick={() => void messagesQuery.fetchNextPage()}
              >
                {messagesQuery.isFetchingNextPage ? "正在加载更早的消息…" : "加载更早的消息"}
              </button>
            ) : null}
          </div>

          <footer className="mc-compose">
            {compose ? (
              <>
                <input
                  type="text"
                  className="mc-input"
                  placeholder="标题（不超过 60 字）"
                  maxLength={60}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  aria-label="消息标题"
                />
                <textarea
                  className="mc-textarea"
                  placeholder={teacher ? "通知内容，全班学生都能看到" : "想问老师什么？"}
                  maxLength={500}
                  rows={3}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  aria-label="消息内容"
                />
                {teacher ? (
                  <div className="mc-target">
                    <select
                      className="mc-select"
                      value={targetModule}
                      onChange={(event) => {
                        setTargetModule(event.target.value);
                        setTargetProject("");
                        setTargetNode("");
                      }}
                      aria-label="跳转目标模块（可不选）"
                    >
                      <option value="">跳转目标（可不选）</option>
                      {targetModules.map((item) => (
                        <option key={item.key} value={item.key}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    {targetModule ? (
                      <select
                        className="mc-select"
                        value={targetProject}
                        onChange={(event) => {
                          setTargetProject(event.target.value);
                          setTargetNode("");
                        }}
                        aria-label="跳转目标项目"
                      >
                        <option value="">选择项目</option>
                        {targetProjects.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {targetProject ? (
                      <select
                        className="mc-select"
                        value={targetNode}
                        onChange={(event) => setTargetNode(event.target.value)}
                        aria-label="跳转目标节点"
                      >
                        <option value="">选择节点</option>
                        {targetNodes.map((name, index) => (
                          <option key={index} value={index}>
                            {`节点 ${index + 1} · ${name}`}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                ) : null}
                {sendMutation.isError ? <p className="mc-error">{sendErrorText}</p> : null}
                <div className="mc-actions">
                  <button
                    type="button"
                    className="mc-ghost"
                    onClick={() => {
                      resetTarget();
                      setCompose(false);
                    }}
                  >
                    取消
                  </button>
                  {canSend ? null : <span className="mc-hint">{sendHint}</span>}
                  <button
                    type="button"
                    className="mc-send"
                    disabled={!canSend || sendMutation.isPending}
                    title={canSend ? undefined : sendHint}
                    onClick={() => sendMutation.mutate()}
                  >
                    <Send aria-hidden="true" />
                    {sendMutation.isPending ? "发送中…" : "发送"}
                  </button>
                </div>
              </>
            ) : (
              <button type="button" className="mc-write" onClick={() => setCompose(true)}>
                <Send aria-hidden="true" />
                {teacher ? "写一条全班通知" : "向老师提问"}
              </button>
            )}
          </footer>
        </div>
      ) : null}
    </div>
  );
}
