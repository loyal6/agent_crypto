<script setup lang="ts">
defineProps<{ x: number; y: number }>()
</script>

<template>
  <g class="asl-node asl-tool-node" :transform="`translate(${x} ${y})`">
    <rect class="asl-node-card" x="-72" y="-52" width="144" height="104" rx="18" />
    <g class="asl-tool-float">
      <g class="asl-gear">
        <circle class="asl-icon-panel" cx="0" cy="-12" r="17" />
        <g class="asl-gear-teeth">
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(0 0 -12)" />
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(60 0 -12)" />
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(120 0 -12)" />
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(180 0 -12)" />
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(240 0 -12)" />
          <rect x="-3" y="-33" width="6" height="8" rx="2" transform="rotate(300 0 -12)" />
        </g>
        <circle class="asl-icon-cut" cx="0" cy="-12" r="6.5" />
      </g>
      <path class="asl-icon-stroke asl-icon-stroke--thick" d="M12 1 L27 16" />
      <path class="asl-icon-stroke asl-icon-stroke--thick" d="M23 12 L31 20" />
      <circle class="asl-icon-dot" cx="31" cy="20" r="3.4" />
    </g>
    <text class="asl-node-title" y="36">Mock Tools</text>
    <text class="asl-node-sub" y="50">内存沙箱</text>
  </g>
</template>
