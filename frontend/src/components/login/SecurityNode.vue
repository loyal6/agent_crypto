<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-security-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card" x="-72" y="-52" width="144" height="104" rx="18" />
    <g class="asl-security-pulse">
      <path class="asl-icon-stroke" d="M-10 -13 V-21 C-10 -31 10 -31 10 -21 V-13" />
      <rect class="asl-icon-panel" x="-20" y="-13" width="40" height="31" rx="8" />
      <circle class="asl-icon-dot" cx="0" cy="0" r="2.8" />
      <path class="asl-icon-stroke asl-icon-stroke--thin" d="M0 3 V10" />
    </g>
    <g class="asl-chain-links">
      <rect x="-43" y="-2" width="14" height="9" rx="4.5" />
      <rect x="-32" y="-2" width="14" height="9" rx="4.5" />
      <rect x="19" y="-2" width="14" height="9" rx="4.5" />
      <rect x="30" y="-2" width="14" height="9" rx="4.5" />
    </g>
    <circle class="asl-hash-node" cx="-47" cy="2.5" r="2" />
    <circle class="asl-hash-node" cx="47" cy="2.5" r="2" />
    <text class="asl-node-title asl-node-title--small" y="36">Security Mechanisms</text>
    <text class="asl-node-sub" y="50">Ed25519 · Nonce</text>
  </g>
</template>
