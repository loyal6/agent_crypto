<script setup lang="ts">
import AgentNode from './AgentNode.vue'
import AuditNode from './AuditNode.vue'
import EcosystemNode from './EcosystemNode.vue'
import FlowConnector from './FlowConnector.vue'
import GatewayNode from './GatewayNode.vue'
import SecurityNode from './SecurityNode.vue'
import ToolNode from './ToolNode.vue'
</script>

<template>
  <div class="asl-flow">
    <div class="asl-flow-head">
      <span class="asl-flow-kicker">
        <span class="asl-flow-live" aria-hidden="true" />
        SYSTEM FLOW
      </span>
      <span class="asl-flow-note">品牌展示 · 非实时实验状态</span>
    </div>

    <div class="asl-flow-scroll" tabindex="0" role="group" aria-label="系统流程图，移动端可横向滚动查看">
      <svg
        class="asl-flow-svg"
        viewBox="0 0 780 480"
        role="img"
        aria-label="Agent 调用 Tool Gateway，再进入 Mock Tools；Mock Tools 分出 Audit Center 和 Security Mechanisms 两条支路，最终汇聚到 Verifiable Security Ecosystem"
      >
        <defs>
          <radialGradient id="asl-flow-core" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stop-color="#1b4b86" stop-opacity=".28" />
            <stop offset="100%" stop-color="#071326" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="asl-node-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#7bc0ff" stop-opacity=".16" />
            <stop offset="55%" stop-color="#7bc0ff" stop-opacity=".02" />
            <stop offset="100%" stop-color="#7d6cff" stop-opacity=".1" />
          </linearGradient>
          <filter id="asl-soft-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle class="asl-flow-halo" cx="390" cy="220" r="208" fill="url(#asl-flow-core)" />
        <g class="asl-orbit-layer" aria-hidden="true">
          <circle class="asl-orbit-ring" cx="390" cy="220" r="158" />
          <circle class="asl-orbit-ring asl-orbit-ring--wide" cx="390" cy="220" r="202" />
          <circle class="asl-orbit-ring asl-orbit-ring--faint" cx="390" cy="220" r="236" />
        </g>

        <FlowConnector id="asl-flow-agent-gateway" d="M192 92 H246" :delay="0.1" :duration="4.4" />
        <FlowConnector id="asl-flow-gateway-tools" d="M402 92 H488" :delay="0.8" :duration="4.7" accent="#91b9ff" />
        <FlowConnector
          id="asl-flow-tools-audit"
          d="M560 150 C560 164 402 164 330 172"
          :delay="1.4"
          :duration="5.2"
          accent="#69b9ff"
        />
        <FlowConnector
          id="asl-flow-tools-security"
          d="M560 150 C560 164 650 164 650 172"
          :delay="1.9"
          :duration="5.5"
          accent="#9290ff"
        />
        <FlowConnector
          id="asl-flow-audit-ecosystem"
          d="M330 288 C330 303 390 303 390 314"
          :delay="2.5"
          :duration="5.1"
          accent="#69b9ff"
        />
        <FlowConnector
          id="asl-flow-security-ecosystem"
          d="M650 288 C650 303 390 303 390 314"
          :delay="3.1"
          :duration="5.7"
          accent="#9290ff"
        />

        <text class="asl-edge-label" x="219" y="80">TOKEN</text>
        <text class="asl-edge-label" x="445" y="80">POLICY</text>
        <text class="asl-edge-label" x="408" y="166">AUDIT TRAIL</text>
        <text class="asl-edge-label" x="564" y="166">CRYPTO PROOFS</text>
        <text class="asl-edge-label asl-edge-label--merge" x="390" y="309">VERIFIED EVIDENCE</text>

        <AgentNode :x="120" :y="92" />
        <GatewayNode :x="330" :y="92" />
        <ToolNode :x="560" :y="92" />
        <AuditNode :x="330" :y="230" />
        <SecurityNode :x="650" :y="230" />
        <EcosystemNode :x="390" :y="376" />

        <g class="asl-flow-caption" aria-hidden="true">
          <text x="390" y="468">CAPABILITY TOKEN · POLICY ENFORCEMENT · VERIFIABLE AUDIT</text>
        </g>
      </svg>
    </div>

    <div class="asl-flow-swipe" aria-hidden="true">
      <span>横向滑动查看完整流程</span>
      <span>→</span>
    </div>
  </div>
</template>
