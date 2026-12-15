import { WS_PATH, type DisplayMessage, type VisualEvent } from "@lc/shared";

/**
 * Receive-only socket with exponential backoff + jitter. Every (re)connect
 * starts with a snapshot, so the scene rebuilds itself after a drop.
 */
export function connectDisplay(onEvent: (ev: VisualEvent) => void): () => void {
  let socket: WebSocket | undefined;
  let attempt = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    socket = new WebSocket(`${proto}://${location.host}${WS_PATH}`);
    socket.onopen = () => (attempt = 0);
    socket.onmessage = (m) => {
      const msg = JSON.parse(m.data) as DisplayMessage;
      if (msg.type === "snapshot") msg.events.forEach(onEvent);
      else onEvent(msg.event);
    };
    socket.onclose = () => {
      if (stopped) return;
      const delay = Math.min(30_000, 500 * 2 ** attempt++) * (0.5 + Math.random() / 2);
      timer = setTimeout(open, delay);
    };
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  };
}
