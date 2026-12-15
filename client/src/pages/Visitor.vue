<script setup lang="ts">
import { computed, ref } from "vue";
import type { FeelingResponse } from "@lc/shared";
import { WHEEL_PASTEL } from "../palette";

const MAX = 140;
const text = ref("");
const sending = ref(false);
const result = ref<FeelingResponse | null>(null);
const remaining = computed(() => MAX - text.value.length);
const canSend = computed(() => !sending.value && text.value.trim().length > 0 && remaining.value >= 0);

async function submit() {
  if (!canSend.value) return;
  sending.value = true;
  try {
    const res = await fetch("/api/feelings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.value }),
    });
    result.value = (await res.json()) as FeelingResponse;
    if (result.value.status === "accepted") text.value = "";
  } catch {
    result.value = { status: "rejected", reason: "resting", message: "The canvas is resting. Try again in a moment." };
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <main class="visitor">
    <form @submit.prevent="submit">
      <label for="feeling">What are you feeling right in this moment?</label>
      <textarea id="feeling" v-model="text" rows="3" :maxlength="MAX" autocomplete="off" />
      <div class="row">
        <span :class="{ warn: remaining < 20 }">{{ remaining }}</span>
        <button :disabled="!canSend">{{ sending ? "Sending…" : "Send to the canvas" }}</button>
      </div>
    </form>
    <p v-if="result?.status === 'accepted'" :style="{ color: WHEEL_PASTEL[result.emotion.core] }">
      Your <em>{{ result.emotion.secondary }}</em> is on the canvas now.
    </p>
    <p v-else-if="result?.status === 'rejected'" class="error">{{ result.message }}</p>
  </main>
</template>

<style scoped>
.visitor { min-height: 100%; display: grid; place-content: center; padding: 2rem; gap: 1.5rem; max-width: 36rem; margin: 0 auto; }
form { display: grid; gap: 1rem; }
label { font-size: 1.6rem; line-height: 1.25; }
textarea { font: inherit; font-size: 1.25rem; padding: 0.75rem; border-radius: 0.5rem; border: 1px solid #ffffff33; background: #ffffff0d; color: inherit; resize: none; }
.row { display: flex; justify-content: space-between; align-items: center; }
.warn { color: #fcae90; }
button { font: inherit; font-size: 1.1rem; padding: 0.75rem 1.25rem; border-radius: 999px; border: 0; background: #f4f1ea; color: #0b1020; }
button:disabled { opacity: 0.4; }
.error { color: #fcae90; }
</style>
