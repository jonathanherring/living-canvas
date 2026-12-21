<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import QrCode from "./QrCode.vue";

defineProps<{ url: string; reduced: boolean }>();
const emit = defineEmits<{ close: [] }>();

const AUTO_CLOSE_MS = 45_000; // installations are often unattended, so the guide never stays up for good
const begin = ref<HTMLButtonElement>();
let timer: ReturnType<typeof setTimeout>;
let previousFocus: Element | null = null;

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape" || e.key === "Enter") {
    e.preventDefault();
    emit("close");
  } else if (e.key === "Tab") {
    // Begin is the only control in the dialog, so keeping focus there is the whole focus trap.
    e.preventDefault();
    begin.value?.focus();
  }
}

onMounted(() => {
  previousFocus = document.activeElement;
  begin.value?.focus({ preventScroll: true });
  timer = setTimeout(() => emit("close"), AUTO_CLOSE_MS);
  addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  removeEventListener("keydown", onKey);
  if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
});
</script>

<template>
  <div class="scrim" @click.self="emit('close')">
    <section class="card" role="dialog" aria-modal="true" aria-labelledby="intro-title" aria-describedby="intro-lead">
      <h1 id="intro-title">Living Canvas</h1>
      <p id="intro-lead" class="lead">A shared canvas that shows how the room is feeling.</p>

      <div class="join">
        <div class="tile"><QrCode v-if="url" :url="url" /></div>
        <div>
          <h2>Take part</h2>
          <ol>
            <li>Scan the code with your phone.</li>
            <li>Answer <em>“What are you feeling right in this moment?”</em></li>
            <li>Watch your feeling join the water as color and motion.</li>
          </ol>
        </div>
      </div>

      <p>Each feeling tints the water for a few minutes, so the canvas slowly becomes a portrait of the room.</p>
      <p class="note">Your words never appear on screen, and the canvas doesn’t save them.</p>

      <footer>
        <ul class="keys" aria-label="Keys for whoever runs the screen">
          <li><kbd>F</kbd> full screen</li>
          <li><kbd>E</kbd> 8-bit icons on/off</li>
          <li><kbd>?</kbd> this guide</li>
        </ul>
        <button ref="begin" type="button" @click="emit('close')">Begin</button>
      </footer>
      <div v-if="!reduced" class="timer" :style="{ animationDuration: `${AUTO_CLOSE_MS}ms` }" aria-hidden="true" />
    </section>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: #060a1c59;
}
.card {
  --unit: clamp(1rem, min(1.35vw, 2.3vh), 2.1rem);
  position: relative;
  width: min(100%, calc(var(--unit) * 40));
  max-height: 100%;
  overflow: auto;
  padding: calc(var(--unit) * 2) calc(var(--unit) * 2.25);
  border: 1px solid #8fded426;
  border-radius: calc(var(--unit) * 1.25);
  background: linear-gradient(155deg, #141c48d1, #0a2c3bd1);
  backdrop-filter: blur(18px);
  box-shadow: 0 2rem 6rem #03061499;
  color: #e9f1f0;
  font-size: var(--unit);
  line-height: 1.45;
}
h1, h2 { margin: 0; font-family: "Cormorant Garamond", "Iowan Old Style", Georgia, serif; font-weight: 400; }
h1 { font-size: 2.9em; line-height: 1.1; }
h2 { font-size: 1.45em; line-height: 1.2; }
p { margin: 1em 0 0; }
.lead { margin-top: 0.35em; font-size: 1.3em; font-style: italic; color: #a9e4dc; }
.join { display: flex; align-items: center; gap: 1.75em; margin-top: 1.5em; }
.tile { flex: none; width: 10.5em; aspect-ratio: 1; }
.tile svg { display: block; width: 100%; }
ol { margin: 0.5em 0 0; padding-left: 1.3em; }
li + li { margin-top: 0.35em; }
.note { margin-top: 0.5em; color: #b9cbd0; }
footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1em 1.5em; margin-top: 1.6em; }
.keys { display: flex; flex-wrap: wrap; gap: 0.5em 1.4em; margin: 0; padding: 0; list-style: none; font-size: 0.85em; color: #b9cbd0; }
.keys li { margin: 0; }
kbd {
  display: inline-block;
  min-width: 1.7em;
  margin-right: 0.3em;
  padding: 0.05em 0.4em;
  border: 1px solid #ffffff40;
  border-radius: 0.35em;
  text-align: center;
  font: inherit;
  color: #e9f1f0;
}
button {
  min-height: 2.75em;
  padding: 0 2em;
  border: 0;
  border-radius: 999px;
  background: #e9f1f0;
  color: #0a1424;
  font: inherit;
  font-size: 1.1em;
  cursor: pointer;
}
button:focus-visible { outline: 2px solid #8fded4; outline-offset: 3px; }
/* A thin line that drains until the guide closes itself. */
.timer {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 2px;
  background: #8fded480;
  transform-origin: left;
  animation: drain linear forwards;
}
@keyframes drain { to { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) { .timer { display: none; } }
@media (max-width: 40rem) {
  .card { padding: 1.5rem; }
  .join { flex-direction: column; align-items: flex-start; gap: 1em; }
  .tile { width: 8em; }
  .keys { display: none; } /* no keyboard on a phone */
}
</style>
