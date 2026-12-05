<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-audit-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card" x="-72" y="-52" width="144" height="104" rx="18" />
    <rect class="asl-icon-panel" x="-24" y="-39" width="38" height="48" rx="5" />
    <path class="asl-icon-stroke" d="M14 -39 L14 -27 L26 -27" />
    <path class="asl-icon-stroke asl-icon-stroke--thin" d="M-16 -24 H8 M-16 -16 H8 M-16 -8 H2" />
    <circle class="asl-icon-ring" cx="14" cy="8" r="13" />
    <path class="asl-icon-stroke asl-icon-stroke--thick" d="M23 17 L31 25" />
    <rect class="asl-scan-line" x="-20" y="-34" width="30" height="2" rx="1" />
    <text class="asl-node-title" y="36">Audit Center</text>
    <text class="asl-node-sub" y="50">Hash · Merkle</text>
  </g>
</template>
