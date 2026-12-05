<script setup lang="ts">
type Particle = {
  left: number
  top: number
  size: number
  delay: number
  duration: number
  dx: number
  dy: number
  opacity: number
}

const particles: Particle[] = Array.from({ length: 24 }, (_, index) => ({
  left: (index * 37 + 11) % 100,
  top: (index * 61 + 17) % 100,
  size: 1.1 + (index % 3) * 0.55,
  delay: -((index * 1.7) % 22),
  duration: 15 + (index % 6) * 2.1,
  dx: (index % 2 === 0 ? 1 : -1) * (8 + (index % 5) * 4),
  dy: -5 - (index % 4) * 3,
  opacity: 0.12 + (index % 4) * 0.045
}))

function particleStyle(particle: Particle): Record<string, string> {
  return {
    left: `${particle.left}%`,
    top: `${particle.top}%`,
    width: `${particle.size}px`,
    height: `${particle.size}px`,
    opacity: String(particle.opacity),
    animationDelay: `${particle.delay}s`,
    animationDuration: `${particle.duration}s`,
    '--asl-drift-x': `${particle.dx}px`,
    '--asl-drift-y': `${particle.dy}px`
  }
}
</script>

<template>
  <div class="asl-particles" aria-hidden="true">
    <span
      v-for="(particle, index) in particles"
      :key="index"
      class="asl-particle"
      :style="particleStyle(particle)"
    />
  </div>
</template>
