<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-gateway-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card asl-node-card--gateway" x="-72" y="-52" width="144" height="104" rx="18" />
    <circle class="asl-gateway-ring" cx="0" cy="-12" r="32" />
    <path
      class="asl-shield"
      d="M0 -41 L27 -29 V-2 C27 15 14 25 0 32 C-14 25 -27 15 -27 -2 V-29 Z"
    />
    <path
      class="asl-shield-highlight"
      d="M-20 -25 L-8 -31 V-4 C-8 4 -12 9 -18 13 Z"
    />
    <path class="asl-check" d="M-11 -6 L-2 5 L14 -13" />
    <text class="asl-node-title" y="36">Tool Gateway</text>
    <text class="asl-node-sub" y="50">策略校验</text>
  </g>
</template>
