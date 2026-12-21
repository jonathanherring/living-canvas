<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import IntroOverlay from "../display/IntroOverlay.vue";
import QrCode from "../display/QrCode.vue";
import { LivingScene } from "../display/scene";
import { connectDisplay } from "../display/socket";

const host = ref<HTMLDivElement>();
const visitorUrl = ref("");
const idle = ref(false);
const intro = ref(false);
const reduced = ref(false);
const scene = new LivingScene();
const cleanups: (() => void)[] = [];
let alive = true;

async function resolveVisitorUrl() {
  const override = new URLSearchParams(location.search).get("url");
  if (override) return override;
  try {
    const cfg = (await (await fetch("/api/config")).json()) as { publicUrl: string | null; lanIp: string | null };
    if (cfg.publicUrl) return cfg.publicUrl;
    const local = ["localhost", "127.0.0.1", "::1"].includes(location.hostname);
    if (local && cfg.lanIp) return `${location.protocol}//${cfg.lanIp}${location.port ? `:${location.port}` : ""}/`;
  } catch {
    /* fall through */
  }
  return `${location.origin}/`;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

const INTRO_KEY = "lc-intro-seen";

/** The guide opens on a browser's first visit. ?intro forces it, ?intro=0 keeps it away. */
function shouldOpenIntro(params: URLSearchParams) {
  if (params.has("intro")) return params.get("intro") !== "0";
  try {
    return localStorage.getItem(INTRO_KEY) === null;
  } catch {
    return true; // private mode
  }
}

function closeIntro() {
  intro.value = false;
  try {
    localStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* private mode */
  }
}

/** Hide the cursor and the full-screen button after 3 s without movement. */
function watchIdle() {
  let timer: ReturnType<typeof setTimeout>;
  const wake = () => {
    idle.value = false;
    clearTimeout(timer);
    timer = setTimeout(() => (idle.value = true), 3000);
  };
  const onKey = (e: KeyboardEvent) => {
    // Skip modifiers and repeats: Cmd+H hides the app on a Mac, and a held key would flicker the guide.
    if ((e.key === "?" || e.key === "h" || e.key === "H") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
      if (intro.value) closeIntro();
      else intro.value = true;
    }
    if (e.key === "f" || e.key === "F") toggleFullscreen();
    if (e.key === "e" || e.key === "E") {
      scene.emoji = !scene.emoji;
      try {
        localStorage.setItem("lc-emoji", scene.emoji ? "1" : "0");
      } catch {
        /* private mode */
      }
    }
  };
  addEventListener("mousemove", wake);
  addEventListener("keydown", onKey);
  wake();
  cleanups.push(() => {
    clearTimeout(timer);
    removeEventListener("mousemove", wake);
    removeEventListener("keydown", onKey);
  });
}

/** Keep the screen from sleeping. The lock is dropped whenever the tab is hidden, so re-take it. */
function keepAwake() {
  let lock: WakeLockSentinel | undefined;
  const take = async () => {
    if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    try {
      lock = await navigator.wakeLock.request("screen");
    } catch {
      /* not allowed (e.g. not a secure context); the screen saver settings will have to do */
    }
  };
  document.addEventListener("visibilitychange", take);
  take();
  cleanups.push(() => {
    document.removeEventListener("visibilitychange", take);
    lock?.release();
  });
}

onMounted(async () => {
  const params = new URLSearchParams(location.search);
  reduced.value = matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("reduced");
  // 8-bit emoji mode is on by default: ?emoji=0 / ?emoji sets it, E toggles it, and the choice is remembered per screen.
  const stored = (() => {
    try {
      return localStorage.getItem("lc-emoji");
    } catch {
      return null;
    }
  })();
  scene.emoji = params.has("emoji") ? params.get("emoji") !== "0" : stored !== "0"; // on by default
  intro.value = shouldOpenIntro(params);
  watchIdle();
  keepAwake();
  resolveVisitorUrl().then((u) => (visitorUrl.value = u));
  await scene.mount(host.value!, { reduced: reduced.value, debug: params.has("debug") });
  if (alive) cleanups.push(connectDisplay((ev) => scene.spawn(ev)));
});

onBeforeUnmount(() => {
  alive = false;
  cleanups.forEach((c) => c());
  scene.destroy();
});
</script>

<template>
  <div class="display" :class="{ idle: idle && !intro }">
    <div ref="host" class="canvas" />

    <aside class="invite" :class="{ away: intro }">
      <p class="prompt">What are you feeling<br />right in this moment?</p>
      <QrCode v-if="visitorUrl" class="qr" :url="visitorUrl" />
    </aside>

    <button class="fs" aria-label="Full screen (F)" @click="toggleFullscreen">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </svg>
    </button>

    <Transition name="guide">
      <IntroOverlay v-if="intro" :url="visitorUrl" :reduced="reduced" @close="closeIntro" />
    </Transition>
  </div>
</template>

<style scoped>
.display { position: fixed; inset: 0; overflow: hidden; background: #060a1c; }
.display.idle { cursor: none; }
.canvas { position: absolute; inset: 0; }

.invite {
  position: absolute;
  right: clamp(1rem, 2.5vw, 3rem);
  bottom: clamp(1rem, 2.5vw, 3rem);
  display: flex;
  align-items: flex-end;
  gap: clamp(0.75rem, 1.2vw, 1.5rem);
  pointer-events: none;
  transition: opacity 0.6s ease;
}
.invite.away { opacity: 0; } /* the guide shows a larger copy of the code */
.prompt {
  margin: 0;
  text-align: right;
  font-family: "Cormorant Garamond", "Iowan Old Style", Georgia, serif;
  font-style: italic;
  font-weight: 300;
  font-size: clamp(0.95rem, 1.25vw, 1.6rem);
  line-height: 1.3;
  letter-spacing: 0.02em;
  color: #e9f1f0;
  opacity: 0.72;
  text-shadow: 0 0 18px #06101cb0;
}
.qr {
  width: clamp(84px, 7.5vw, 150px);
  height: auto;
  opacity: 0.9;
  filter: drop-shadow(0 0 22px #6fd6d433);
}

.fs {
  position: absolute;
  top: 1rem;
  right: 1rem;
  padding: 0.6rem;
  border: 1px solid #ffffff30;
  border-radius: 999px;
  background: #0b142899;
  color: #e9f1f0;
  cursor: pointer;
  transition: opacity 0.8s;
}
.idle .fs { opacity: 0; pointer-events: none; }

.guide-enter-active, .guide-leave-active { transition: opacity 0.6s ease; }
.guide-enter-from, .guide-leave-to { opacity: 0; }
.guide-leave-active { pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .guide-enter-active, .guide-leave-active { transition: none; }
}
</style>
