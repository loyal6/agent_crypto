<script setup lang="ts">
import { useReducedMotion } from '@/composables/useReducedMotion'

const props = withDefaults(
  defineProps<{
    id: string
    d: string
    delay?: number
    duration?: number
    accent?: string
  }>(),
  {
    delay: 0,
    duration: 4.8,
    accent: '#78bdff'
  }
)

const reducedMotion = useReducedMotion()
</script>

<template>
  <g class="asl-connector">
    <path
      :id="props.id"
      class="asl-connector-halo"
      :d="props.d"
      :stroke="props.accent"
      vector-effect="non-scaling-stroke"
    />
    <path
      class="asl-connector-line"
      :d="props.d"
      :stroke="props.accent"
      :style="{
        animationDelay: `${props.delay}s`,
        animationDuration: `${props.duration}s`
      }"
      vector-effect="non-scaling-stroke"
    />
    <circle v-if="!reducedMotion" class="asl-flow-dot" r="3.1" :fill="props.accent">
      <animateMotion
        :dur="`${props.duration}s`"
        :begin="`${props.delay}s`"
        repeatCount="indefinite"
        rotate="auto"
      >
        <mpath :href="`#${props.id}`" />
      </animateMotion>
    </circle>
  </g>
</template>
