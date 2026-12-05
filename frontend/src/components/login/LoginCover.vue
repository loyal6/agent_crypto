<script setup lang="ts">
import LoginFlow from './LoginFlow.vue'

const features = [
  { index: '01', label: 'Reproducible', cn: '可复现' },
  { index: '02', label: 'Verifiable', cn: '可验证' },
  { index: '03', label: 'Modular', cn: '模块化' },
  { index: '04', label: 'Auditable', cn: '可审计' }
]
</script>

<template>
  <section class="asl-cover" aria-labelledby="asl-cover-title">
    <header class="asl-cover-brand">
      <div class="asl-brand-mark" aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <defs>
            <linearGradient id="asl-brand-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#8fd0ff" />
              <stop offset="100%" stop-color="#7d83ff" />
            </linearGradient>
          </defs>
          <path
            d="M24 4 40 11v11c0 10-6.6 17.4-16 22-9.4-4.6-16-12-16-22V11Z"
            fill="none"
            stroke="url(#asl-brand-gradient)"
            stroke-width="1.8"
          />
          <path d="m15 23 6 6 12-13" fill="none" stroke="url(#asl-brand-gradient)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <div class="asl-brand-copy">
        <span class="asl-brand-name">ASL / AGENT SECURITY LAB</span>
        <span class="asl-brand-meta">LOCAL RESEARCH PROTOTYPE · PHASE 6</span>
      </div>
      <span class="asl-brand-status"><span class="asl-status-dot" />LOCAL</span>
    </header>

    <div class="asl-cover-copy">
      <div class="asl-eyebrow">
        <span>SECURE</span>
        <span class="asl-eyebrow-sep">·</span>
        <span>AUDIT</span>
        <span class="asl-eyebrow-sep">·</span>
        <span>VERIFY</span>
      </div>
      <h1 id="asl-cover-title">
        <span>Agent</span>
        <span>Security Lab</span>
      </h1>
      <p class="asl-cover-lead">
        为 LLM Agent 构建可验证的工具调用边界。
        <span>从能力令牌到 Merkle 审计，让每一次调用都有据可查。</span>
      </p>
    </div>

    <LoginFlow />

    <footer class="asl-cover-footer">
      <div class="asl-feature-grid">
        <div v-for="feature in features" :key="feature.label" class="asl-feature">
          <span class="asl-feature-index">{{ feature.index }}</span>
          <span class="asl-feature-label">{{ feature.label }}</span>
          <span class="asl-feature-cn">{{ feature.cn }}</span>
        </div>
      </div>
      <p class="asl-cover-footnote">
        <span class="asl-footnote-line" />
        Cryptographic authorization · Tool Gateway · Verifiable audit trail
      </p>
    </footer>
  </section>
</template>
