<script setup lang="ts">
import AmbientParticles from './AmbientParticles.vue'
</script>

<template>
  <div class="asl-backdrop" aria-hidden="true">
    <div class="asl-backdrop-base" />
    <div class="asl-glow asl-glow-a" />
    <div class="asl-glow asl-glow-b" />
    <div class="asl-glow asl-glow-c" />
    <div class="asl-circuit" />
    <AmbientParticles />
    <div class="asl-vignette" />
  </div>
</template>
