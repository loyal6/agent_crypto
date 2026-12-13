<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElIcon, ElMessage } from 'element-plus'
import { Moon, Sunny } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'
import { APP_COMMIT } from '@/utils/build'

const auth = useAuthStore()
const { isDark, toggleTheme, printWithLightTheme } = useTheme()
const route = useRoute()
const router = useRouter()

const frontendCommit = APP_COMMIT
const backendCommit = computed(() => auth.system?.git_commit?.slice(0, 7) ?? '未知')
const active = computed(() => (route.name as string) || 'dashboard')
const mobileTarget = ref('dashboard')
watchEffect(() => {
  mobileTarget.value = ['connection', 'authorization', 'audit', 'analysis', 'agent-lab'].includes(String(route.name))
    ? String(route.name)
    : 'dashboard'
})
function goMobile(name: string): void {
  void router.push({ name })
}
const pageName = computed(() => {
  if (route.name === 'connection') return '连接验证'
  if (route.name === 'authorization') return '授权中心'
  if (route.name === 'audit') return '审计中心'
  if (route.name === 'analysis') return '实验分析'
  if (route.name === 'agent-lab') return '智能体实验台'
  if (route.name === 'dashboard') return '系统总览'
  return String(route.name || '')
})

function logout(): void {
  auth.logout()
  ElMessage.info('已断开本地会话')
  void router.replace({ name: 'login' })
}

function printPage(): void {
  printWithLightTheme()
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
        <el-menu-item index="dashboard" :route="{ name: 'dashboard' }">系统总览</el-menu-item>
        <el-menu-item index="authorization" :route="{ name: 'authorization' }">授权中心</el-menu-item>
        <el-menu-item index="audit" :route="{ name: 'audit' }">审计中心</el-menu-item>
        <el-menu-item index="analysis" :route="{ name: 'analysis' }">实验分析</el-menu-item>
        <el-menu-item index="agent-lab" :route="{ name: 'agent-lab' }">智能体实验台</el-menu-item>
        <el-menu-item index="connection" :route="{ name: 'connection' }">连接验证</el-menu-item>
      </el-menu>
      <div class="aside-foot">Phase6 · 安全工作台</div>
    </el-aside>

    <el-container>
      <el-header class="topbar">
        <div class="crumbs">Agent Security Lab / {{ pageName }}</div>
        <el-select v-model="mobileTarget" class="mobile-nav" size="small" @change="goMobile">
          <el-option label="系统总览" value="dashboard" />
          <el-option label="授权中心" value="authorization" />
          <el-option label="审计中心" value="audit" />
          <el-option label="实验分析" value="analysis" />
          <el-option label="智能体实验台" value="agent-lab" />
          <el-option label="连接验证" value="connection" />
        </el-select>
        <div class="status">
          <span class="dot" :class="{ ok: auth.connected }" />
          <span>{{ auth.connected ? 'Bearer 已加载' : '未认证' }}</span>
          <el-divider direction="vertical" />
          <span class="mono" title="前端构建提交 / 后端运行提交">FE {{ frontendCommit }} · BE {{ backendCommit }}</span>
          <el-button
            class="theme-toggle"
            link
            type="primary"
            :title="isDark ? '切换到浅色模式' : '切换到深色模式'"
            :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'"
            @click="toggleTheme"
          >
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
            {{ isDark ? '浅色' : '深色' }}
          </el-button>
          <el-button class="print-button" link type="primary" @click="printPage">打印</el-button>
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
  color: #2f476d;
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
  font-size: 14px;
  font-weight: 700;
  background: linear-gradient(135deg, #ecf0f8, #f0eef9);
  color: #404040;
}
.name {
  font-size: 15px;
  font-weight: 600;
  color: #19428c;
}
.sub {
  font-size: 13px;
  color: #354052;
  margin-top: 2px;
}
.menu {
  border-right: none;
  background: transparent;
  --el-menu-bg-color: transparent;
  --el-menu-text-color: #1f2937;
  --el-menu-hover-bg-color: #dbe5f1;
  --el-menu-active-color: #0f172a;
}
.menu :deep(.el-menu-item.is-active) {
  background: #e6ecf6;
  border-radius: 8px;
}
.aside-foot {
  margin-top: auto;
  padding: 10px;
  font-size: 13px;
  color: #333c4d;
}
.topbar {
  height: 56px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.crumbs {
  color: var(--text-secondary);
  font-size: 15px;
}
.mobile-nav {
  display: none;
  width: 128px;
}
.status {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--text-secondary);
}
.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 600;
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
@media (max-width: 900px) {
  .aside {
    display: none;
  }
  .crumbs {
    display: none;
  }
  .mobile-nav {
    display: block;
  }
  .status .mono,
  .status :deep(.el-divider) {
    display: none;
  }
  .main {
    padding: 16px 14px;
  }
}
</style>
