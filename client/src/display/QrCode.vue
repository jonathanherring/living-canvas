<script setup lang="ts">
import { computed } from "vue";
import qrcode from "qrcode-generator";

const props = defineProps<{ url: string }>();

/** QR as an SVG path of rounded dots, drawn on a soft light tile so every phone camera reads it. */
const qr = computed(() => {
  const q = qrcode(0, "M");
  q.addData(props.url);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 0.5},${r + 0.08}a.42.42 0 1 1 0 .84a.42.42 0 1 1 0-.84`;
  return { n, d };
});
</script>

<template>
  <svg :viewBox="`-2 -2 ${qr.n + 4} ${qr.n + 4}`" role="img" :aria-label="`Scan to visit ${url}`">
    <rect x="-2" y="-2" :width="qr.n + 4" :height="qr.n + 4" rx="2.5" fill="#eef2f0" />
    <path :d="qr.d" fill="#0a1424" />
  </svg>
</template>
