<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const commit = computed(() => auth.system?.git_commit?.slice(0, 7) ?? 'unknown')
const active = computed(() => (route.name as string) || 'home')

const planned = [
  { key: 'agent-lab', label: '智能体实验台' },
  { key: 'authorization', label: '授权中心' },
  { key: 'audit', label: '审计中心' },
  { key: 'analysis', label: '实验分析' }
]

function logout(): void {
  auth.logout()
  ElMessage.info('已断开本地会话')
  void router.replace({ name: 'login' })
}
</script>

<template>
  <el-container class="shell">
    <el-aside width="236px" class="aside">
      <div class="brand">
        <div class="mark">ASL</div>
        <div>
          <div class="name">Agent Security Lab</div>
          <div class="sub">本地答辩控制台</div>
        </div>
      </div>
      <el-menu :default-active="active" class="menu" router>
        <el-menu-item index="home" :route="{ name: 'home' }">连接验证</el-menu-item>
        <el-menu-item v-for="item in planned" :key="item.key" :index="item.key" disabled>
          {{ item.label }}
          <span class="soon">规划中</span>
        </el-menu-item>
      </el-menu>
      <div class="aside-foot">Phase6 · 第二阶段</div>
    </el-aside>

    <el-container>
      <el-header class="topbar">
        <div class="crumbs">总览 / {{ route.name === 'home' ? '连接验证' : route.name }}</div>
        <div class="status">
          <span class="dot" :class="{ ok: auth.connected }" />
          <span>{{ auth.connected ? '后端已连接' : '未连接' }}</span>
          <el-divider direction="vertical" />
          <span class="mono">{{ commit }}</span>
          <el-button link type="primary" @click="logout">退出</el-button>
        </div>
      </el-header>
      <el-main class="main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped>
.shell {
  min-height: 100vh;
}
.aside {
  background: var(--sidebar-bg);
  color: #c9d5e8;
  display: flex;
  flex-direction: column;
  padding: 18px 12px;
}
.brand {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 4px 8px 22px;
}
.mark {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  background: linear-gradient(135deg, #2f6fed, #7a5af8);
  color: #fff;
}
.name {
  font-size: 13px;
  font-weight: 600;
  color: #eef3fc;
}
.sub {
  font-size: 11px;
  color: #7f90ad;
  margin-top: 2px;
}
.menu {
  border-right: none;
  background: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #a9b8d1;
  --el-menu-hover-bg-color: #182236;
  --el-menu-active-color: #ffffff;
}
.menu :deep(.el-menu-item.is-active) {
  background: #1b2a47;
  border-radius: 8px;
}
.soon {
  margin-left: auto;
  font-size: 10px;
  color: #6a7c9b;
}
.aside-foot {
  margin-top: auto;
  padding: 10px;
  font-size: 11px;
  color: #66789a;
}
.topbar {
  height: 56px;
  background: #fff;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.crumbs {
  color: var(--text-secondary);
  font-size: 13px;
}
.status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--deny);
}
.dot.ok {
  background: var(--allow);
}
.mono {
  font-family: ui-monospace, Consolas, monospace;
}
.main {
  background: var(--bg-page);
  padding: 20px 22px;
}
</style>
