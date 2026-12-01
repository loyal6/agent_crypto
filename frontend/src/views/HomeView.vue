<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { fetchHealth, fetchSystemInfo } from '@/api/system'
import type { HealthInfo, SystemInfo } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/http'

const auth = useAuthStore()
const router = useRouter()
const health = ref<HealthInfo | null>(null)
const system = ref<SystemInfo | null>(null)
const loading = ref(false)
const error = ref('')

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    health.value = await fetchHealth()
    system.value = await fetchSystemInfo()
  } catch (failure) {
    error.value = failure instanceof ApiError
      ? `${failure.code}: ${failure.message}`
      : '加载失败'
  } finally {
    loading.value = false
  }
}

function logout(): void {
  auth.logout()
  ElMessage.info('已断开本地会话')
  void router.replace({ name: 'login' })
}

onMounted(load)
</script>

<template>
  <div class="home">
    <header class="page-head">
      <div>
        <h1>连接验证</h1>
        <p>Phase6 第二阶段：确认 Vite + Axios + Bearer Token 能真实访问 FastAPI。</p>
      </div>
      <div class="actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" plain @click="logout">断开连接</el-button>
      </div>
    </header>

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="block" />

    <el-row :gutter="16">
      <el-col :xs="24" :md="12" :xl="6">
        <el-card shadow="never" class="tile">
          <div class="tile-label">后端状态</div>
          <div class="tile-value">
            <span class="dot" :class="{ ok: health?.status === 'ok' }" />
            {{ health?.status === 'ok' ? '已连接' : '未连接' }}
          </div>
          <div class="tile-meta">v{{ health?.version ?? '-' }} · 运行 {{ health?.uptime_seconds ?? 0 }}s</div>
        </el-card>
      </el-col>
      <el-col :xs="24" :md="12" :xl="6">
        <el-card shadow="never" class="tile">
          <div class="tile-label">代码版本</div>
          <div class="tile-value mono">{{ system?.git_commit?.slice(0, 10) ?? '-' }}</div>
          <div class="tile-meta">{{ system?.profile ?? '-' }}</div>
        </el-card>
      </el-col>
      <el-col :xs="24" :md="12" :xl="6">
        <el-card shadow="never" class="tile">
          <div class="tile-label">审计日志</div>
          <div class="tile-value">{{ system?.audit.entries ?? 0 }} 条</div>
          <div class="tile-meta">状态 {{ system?.audit.status ?? '-' }}</div>
        </el-card>
      </el-col>
      <el-col :xs="24" :md="12" :xl="6">
        <el-card shadow="never" class="tile">
          <div class="tile-label">DeepSeek 实时接口</div>
          <div class="tile-value">{{ system?.deepseek.configured ? '已配置' : '未配置' }}</div>
          <div class="tile-meta">
            {{ system?.deepseek.live_calls_used ?? 0 }} / {{ system?.deepseek.live_calls_limit ?? 0 }} 次
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" class="block">
      <template #header>系统信息（GET /api/system/info）</template>
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="Python">{{ system?.python ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="Platform">{{ system?.platform ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="数据目录">{{ system?.data_dir ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="结果目录">{{ system?.results_dir ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="审计数据库">{{ system?.audit.database ?? '-' }}</el-descriptions-item>
        <el-descriptions-item label="log_id">{{ system?.audit.log_id ?? '-' }}</el-descriptions-item>
      </el-descriptions>
      <p class="note">
        这是连接验证页，不是最终 Dashboard。第三阶段会基于同一 API 层实现指标卡、图表与最近事件。
      </p>
    </el-card>
  </div>
</template>

<style scoped>
.page-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  margin-bottom: 18px;
}
.page-head h1 {
  margin: 0 0 6px;
  font-size: 22px;
}
.page-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
}
.actions {
  display: flex;
  gap: 8px;
}
.block {
  margin-top: 16px;
}
.tile-label {
  color: var(--text-secondary);
  font-size: 12px;
}
.tile-value {
  margin-top: 10px;
  font-size: 22px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}
.tile-meta {
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 12px;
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
  font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
  font-size: 18px;
}
.note {
  margin: 14px 0 0;
  color: var(--text-secondary);
  font-size: 12px;
}
</style>
