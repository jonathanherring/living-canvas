<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { FeelingResponse } from "@lc/shared";
import { SECONDARY_WORD, WHEEL_PASTEL } from "../palette";

const MAX = 140;
const RESET_MS = 8_000; // kiosk: ready for the next person
const CARE_RESET_MS = 60_000; // leave the support message up longer

const text = ref("");
const sending = ref(false);
const result = ref<FeelingResponse | null>(null);
const remaining = computed(() => MAX - text.value.length);
const canSend = computed(() => !sending.value && text.value.trim().length > 0 && remaining.value >= 0);
const accepted = computed(() => (result.value?.status === "accepted" ? result.value : null));
const error = computed(() => (result.value?.status === "rejected" ? result.value.message : ""));
const echo = computed(() => (accepted.value ? WHEEL_PASTEL[accepted.value.emotion.core] : ""));

// Anonymous per-device id for fair rate limiting on shared Wi-Fi. Not personal data.
// (crypto.randomUUID needs a secure context, which a LAN http:// URL isn't.)
const clientId = (() => {
  try {
    let id = localStorage.getItem("lc-client");
    if (!id) localStorage.setItem("lc-client", (id = Math.random().toString(36).slice(2) + Date.now().toString(36)));
    return id;
  } catch {
    return undefined;
  }
})();

let resetTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleReset(ms: number) {
  clearTimeout(resetTimer);
  resetTimer = setTimeout(reset, ms);
}
function reset() {
  clearTimeout(resetTimer);
  result.value = null;
}
onBeforeUnmount(() => clearTimeout(resetTimer));

async function submit() {
  if (!canSend.value) return;
  sending.value = true;
  try {
    const res = await fetch("/api/feelings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.value, clientId }),
    });
    result.value = (await res.json()) as FeelingResponse;
  } catch {
    result.value = { status: "rejected", reason: "resting", message: "The canvas is resting. Try again in a moment." };
  } finally {
    sending.value = false;
  }
  if (accepted.value) {
    text.value = "";
    (document.activeElement as HTMLElement | null)?.blur(); // drop the phone keyboard
    scheduleReset(accepted.value.support === "crisis" ? CARE_RESET_MS : RESET_MS);
  }
}
</script>

<template>
  <main class="visitor">
    <div class="sky" aria-hidden="true" />

    <Transition name="fade" mode="out-in">
      <section v-if="accepted" key="done" class="done" :style="{ '--echo': echo }" @click="reset">
        <div class="bloom" aria-hidden="true" />
        <p class="line" role="status">
          Your <em>{{ SECONDARY_WORD[accepted.emotion.secondary] }}</em> is on the canvas now.
        </p>
        <div v-if="accepted.support === 'crisis'" class="care" @click.stop>
          <p>Thank you for sharing that. It sounds heavy, and you don't have to carry it alone.</p>
          <p>
            You can talk to someone right now, any time:
            <a href="tel:988">call 988</a> or <a href="sms:988">text 988</a>
            (Suicide &amp; Crisis Lifeline, US). It's free and confidential.
          </p>
          <button class="ghost" @click="reset">Back</button>
        </div>
        <p v-else class="hint">Tap anywhere to share another</p>
      </section>

      <form v-else key="ask" @submit.prevent="submit">
        <label for="feeling">What are you feeling right in this moment?</label>
        <textarea
          id="feeling"
          v-model="text"
          rows="3"
          :maxlength="MAX"
          autocomplete="off"
          autocapitalize="sentences"
          enterkeyhint="send"
          placeholder="A word or a few…"
          @keydown.enter.exact.prevent="submit"
        />
        <div class="row">
          <span class="count" :class="{ warn: remaining < 20 }" aria-live="polite">{{ remaining }}</span>
          <button :disabled="!canSend">{{ sending ? "Sending…" : "Send to the canvas" }}</button>
        </div>
        <p class="error" role="alert">{{ error }}</p>
      </form>
    </Transition>
  </main>
</template>

<style scoped>
.visitor {
  position: relative;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: max(2rem, env(safe-area-inset-top)) 1.5rem max(2rem, env(safe-area-inset-bottom));
  overflow: hidden;
  background: #0e1224;
}
/* A single soft gradient that drifts slowly through the wheel's pastels. */
.sky {
  position: absolute;
  inset: -50%;
  background:
    radial-gradient(40% 35% at 30% 30%, #aee4de38, transparent 70%),
    radial-gradient(45% 40% at 70% 60%, #f08ab430, transparent 70%),
    radial-gradient(40% 40% at 40% 80%, #aebade38, transparent 70%),
    radial-gradient(35% 30% at 75% 20%, #f0ea8a24, transparent 70%);
  filter: blur(20px);
  animation: drift 40s ease-in-out infinite alternate;
}
@keyframes drift {
  from { transform: rotate(0deg) scale(1); }
  to { transform: rotate(35deg) scale(1.15) translate(4%, -3%); }
}
form, .done { position: relative; width: min(34rem, 100%); }
form { display: grid; gap: 1.25rem; }
label {
  font-size: clamp(1.9rem, 8vw, 2.8rem);
  line-height: 1.12;
  letter-spacing: -0.01em;
  font-weight: 400;
}
textarea {
  font: inherit;
  font-size: 1.35rem;
  line-height: 1.4;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid #ffffff26;
  background: #ffffff0a;
  color: inherit;
  resize: none;
  outline: none;
  transition: border-color 0.3s, background 0.3s;
}
textarea::placeholder { color: #f4f1ea59; font-style: italic; }
textarea:focus { border-color: #f4f1ea80; background: #ffffff12; }
.row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.count { font-size: 0.95rem; opacity: 0.55; font-variant-numeric: tabular-nums; }
.count.warn { color: #fcae90; opacity: 1; }
button {
  font: inherit;
  font-size: 1.15rem;
  min-height: 3.25rem;
  padding: 0 1.6rem;
  border-radius: 999px;
  border: 0;
  background: #f4f1ea;
  color: #0e1224;
  cursor: pointer;
  transition: opacity 0.3s, transform 0.15s;
}
button:active:not(:disabled) { transform: scale(0.97); }
button:disabled { opacity: 0.35; cursor: default; }
button.ghost { background: transparent; color: inherit; border: 1px solid currentColor; }
.error { min-height: 1.5em; margin: 0; color: #fcae90; font-size: 1.05rem; }

.done { min-height: 60dvh; display: grid; place-content: center; text-align: center; gap: 1.5rem; cursor: pointer; }
/* The screen briefly fills with the matched color, then settles into a glow. */
.bloom {
  position: fixed;
  inset: 0;
  background: radial-gradient(circle at 50% 45%, var(--echo) 0%, color-mix(in srgb, var(--echo) 35%, transparent) 45%, transparent 75%);
  animation: bloom 2.4s cubic-bezier(0.2, 0.7, 0.2, 1) both;
  pointer-events: none;
}
@keyframes bloom {
  0% { opacity: 0; transform: scale(0.4); }
  30% { opacity: 1; transform: scale(1.6); }
  100% { opacity: 0.55; transform: scale(1.1); }
}
.line { position: relative; font-size: clamp(1.7rem, 7vw, 2.4rem); line-height: 1.2; margin: 0; }
.line em { color: var(--echo); }
.hint { position: relative; opacity: 0.5; font-size: 0.95rem; margin: 0; }
.care {
  position: relative;
  text-align: left;
  font-size: 1.15rem;
  line-height: 1.5;
  background: #0e1224d9;
  border-radius: 1rem;
  padding: 1.25rem 1.4rem;
  cursor: auto;
}
.care p { margin: 0 0 0.9rem; }
.care a { color: var(--echo); font-weight: 600; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.6s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .sky { animation-duration: 120s; }
  .bloom { animation: none; opacity: 0.5; }
}
</style>
