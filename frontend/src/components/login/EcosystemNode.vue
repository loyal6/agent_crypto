<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-ecosystem-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card asl-node-card--ecosystem" x="-104" y="-52" width="208" height="104" rx="24" />
    <circle class="asl-ecosystem-orbit" cx="0" cy="-13" r="36" />
    <path
      class="asl-shield asl-shield--ecosystem"
      d="M0 -40 L27 -29 V-3 C27 14 14 24 0 31 C-14 24 -27 14 -27 -3 V-29 Z"
    />
    <path class="asl-check asl-check--ecosystem" d="M-11 -8 L-2 3 L14 -15" />
    <text class="asl-node-title asl-node-title--ecosystem" y="36">Verifiable Security</text>
    <text class="asl-node-sub" y="50">Ecosystem · 可审计 · 可验证</text>
  </g>
</template>
