import type { WebSocket, WebSocketServer } from "ws";
import type { DisplayMessage, VisualEvent } from "@lc/shared";

/** Where accepted events go. WebSocket today; serial/DMX/OSC can be added later. */
export interface EventSink {
  publish(event: VisualEvent): void;
}

export class RingBuffer<T> {
  private items: T[] = [];
  constructor(private readonly capacity: number) {}
  push(item: T) {
    this.items.push(item);
    if (this.items.length > this.capacity) this.items.shift();
  }
  toArray(): T[] {
    return [...this.items];
  }
}

export class WebSocketSink implements EventSink {
  constructor(
    private readonly wss: WebSocketServer,
    private readonly history: RingBuffer<VisualEvent>,
  ) {
    wss.on("connection", (socket) => {
      send(socket, { type: "snapshot", events: history.toArray() });
      // Displays only receive. A socket that sends anything is not a display: close it.
      socket.on("message", () => socket.close(1008, "receive only"));
    });

    // Heartbeat so dead connections (sleeping laptops, proxies) get cleaned up.
    const alive = new WeakSet<WebSocket>();
    wss.on("connection", (s) => {
      alive.add(s);
      s.on("pong", () => alive.add(s));
    });
    const timer = setInterval(() => {
      for (const s of wss.clients) {
        if (!alive.has(s)) {
          s.terminate();
          continue;
        }
        alive.delete(s);
        s.ping();
      }
    }, 30_000);
    wss.on("close", () => clearInterval(timer));
  }

  publish(event: VisualEvent) {
    const msg: DisplayMessage = { type: "event", event };
    for (const s of this.wss.clients) send(s, msg);
  }
}

function send(socket: WebSocket, msg: DisplayMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
}
