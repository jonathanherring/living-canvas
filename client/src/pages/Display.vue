<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { LivingScene } from "../display/scene";
import { connectDisplay } from "../display/socket";

const host = ref<HTMLDivElement>();
const scene = new LivingScene();
let disconnect: (() => void) | undefined;
let alive = true;

onMounted(async () => {
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("reduced");
  await scene.mount(host.value!, { reduced, debug: params.has("debug") });
  if (alive) disconnect = connectDisplay((ev) => scene.spawn(ev));
});

onBeforeUnmount(() => {
  alive = false;
  disconnect?.();
  scene.destroy();
});
</script>

<template><div ref="host" class="display" /></template>

<style scoped>
.display { position: fixed; inset: 0; overflow: hidden; background: #060a1c; }
</style>
