<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-agent-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card" x="-72" y="-52" width="144" height="104" rx="18" />
    <g class="asl-agent-float">
      <line class="asl-icon-stroke" x1="0" y1="-45" x2="0" y2="-37" />
      <circle class="asl-icon-dot asl-agent-led" cx="0" cy="-47" r="2.6" />
      <rect class="asl-icon-panel" x="-21" y="-36" width="42" height="30" rx="10" />
      <circle class="asl-icon-dot" cx="-9" cy="-23" r="2.4" />
      <circle class="asl-icon-dot" cx="9" cy="-23" r="2.4" />
      <path class="asl-icon-stroke asl-icon-stroke--thin" d="M-6 -14 H6" />
      <rect class="asl-icon-panel" x="-15" y="-2" width="30" height="20" rx="7" />
      <path class="asl-icon-stroke" d="M-15 4 H-26 M15 4 H26" />
      <circle class="asl-icon-dot" cx="-28" cy="4" r="3" />
      <circle class="asl-icon-dot" cx="28" cy="4" r="3" />
    </g>
    <text class="asl-node-title" y="36">Agent</text>
    <text class="asl-node-sub" y="50">请求构造</text>
  </g>
</template>
