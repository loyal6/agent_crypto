<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElIcon, ElMessage } from 'element-plus'
import { Key, Link, Moon, Right, Sunny } from '@element-plus/icons-vue'
import LoginBackdrop from '@/components/login/LoginBackdrop.vue'
import LoginCover from '@/components/login/LoginCover.vue'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/composables/useTheme'
import { DEFAULT_API_BASE } from '@/api/session'
import '@/styles/login-visual.css'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const { isDark, toggleTheme } = useTheme()

const baseUrl = ref(auth.baseUrl || DEFAULT_API_BASE)
const token = ref('')
const localError = ref('')

async function submit(): Promise<void> {
  localError.value = ''
  if (!token.value.trim()) {
    localError.value = '请输入 API Token'
    return
  }
  try {
    await auth.connect(baseUrl.value, token.value)
    ElMessage.success(`已连接 ${auth.system?.profile ?? 'local'} 后端`)
    const target = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(target)
  } catch {
    localError.value = auth.error || '连接失败'
  }
}
</script>

<template>
  <div class="login-page">
    <LoginBackdrop />

    <button
      class="asl-theme-switch"
      type="button"
      :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'"
      :title="isDark ? '切换到浅色模式' : '切换到深色模式'"
      @click="toggleTheme"
    >
      <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
      <span>{{ isDark ? '浅色模式' : '深色模式' }}</span>
    </button>

    <main class="asl-login-shell">
      <LoginCover class="asl-login-cover" />

      <section class="asl-login-panel" aria-labelledby="asl-login-title">
        <div class="asl-login-card">
          <div class="asl-login-card-top">
            <span class="asl-login-kicker">
              <span class="asl-login-pulse" aria-hidden="true" />
              LOCAL ACCESS
            </span>
            <span class="asl-login-mono">LOOPBACK / 01</span>
          </div>

          <h2 id="asl-login-title">进入实验平台</h2>
          <p class="asl-login-intro">
            使用本地 API Token 建立已认证会话。
            <span>Token 只保存在页面内存，不写入浏览器存储。</span>
          </p>

          <el-form class="asl-login-form" label-position="top" @submit.prevent="submit">
            <el-form-item label="API Base URL">
              <el-input
                v-model="baseUrl"
                size="large"
                placeholder="http://127.0.0.1:8000"
                spellcheck="false"
              >
                <template #prefix>
                  <el-icon class="asl-field-icon"><Link /></el-icon>
                </template>
              </el-input>
            </el-form-item>

            <el-form-item label="API Token">
              <el-input
                v-model="token"
                size="large"
                type="password"
                show-password
                placeholder="由管理员私下提供"
                spellcheck="false"
                @keyup.enter="submit"
              >
                <template #prefix>
                  <el-icon class="asl-field-icon"><Key /></el-icon>
                </template>
              </el-input>
            </el-form-item>

            <el-alert
              v-if="localError"
              class="asl-login-alert"
              :title="localError"
              type="error"
              :closable="false"
              show-icon
            />

            <el-button
              class="submit asl-submit"
              type="primary"
              size="large"
              :loading="auth.loading"
              @click="submit"
            >
              <span>连接并进入</span>
              <el-icon v-if="!auth.loading" class="asl-submit-icon"><Right /></el-icon>
            </el-button>
          </el-form>

          <div class="asl-login-hint">
            <span class="asl-hint-mark" aria-hidden="true" />
            <span>Token 由管理员私下提供，只保存在当前页面内存，不会写入 localStorage 或构建变量；刷新页面后需要重新认证。</span>
          </div>
        </div>

        <div class="asl-login-foot">
          <span>ASL / PHASE 6</span>
          <span>CAPABILITY TOKEN · VERIFIABLE AUDIT</span>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.login-page {
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  color: #124f93;
}

.asl-login-shell {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(360px, 0.78fr);
  gap: clamp(36px, 5vw, 84px);
  align-items: center;
  width: min(1480px, calc(100vw - 96px));
  min-height: 100vh;
  margin: 0 auto;
  padding: 36px 0;
}

.asl-login-cover {
  min-width: 0;
}

.asl-theme-switch {
  position: fixed;
  top: 22px;
  right: 26px;
  z-index: 12;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-card);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  color: var(--text-primary);
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  letter-spacing: 1px;
  cursor: pointer;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}

.asl-theme-switch:hover {
  border-color: var(--brand);
  color: var(--brand);
}

.asl-theme-switch .el-icon {
  font-size: 15px;
}

.asl-login-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.asl-login-card {
  position: relative;
  overflow: hidden;
  padding: clamp(24px, 2.8vw, 38px);
  border: 1px solid rgba(127, 169, 225, 0.48);
  border-radius: 24px;
  background: linear-gradient(145deg, rgba(229, 237, 246, 0.55), rgba(228, 235, 245, 0.55)),
    rgba(228, 235, 245, 0.55);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
  backdrop-filter: blur(18px);
}

.asl-login-card::before {
  position: absolute;
  top: 0;
  left: 10%;
  width: 55%;
  height: 1px;
  content: '';
  background: linear-gradient(90deg, transparent, rgba(239, 245, 249, 0.55), transparent);
}

.asl-login-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.asl-login-kicker,
.asl-login-mono {
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  letter-spacing: 1.3px;
  color: #274564;
}

.asl-login-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #154d81;
}

.asl-login-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #edf9f5;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}

.asl-login-mono {
  color: #2e3f52;
  font-size: 12px;
}

.asl-login-card h2 {
  margin: 0;
  font-size: clamp(24px, 2.2vw, 30px);
  font-weight: 650;
  letter-spacing: -0.4px;
  color: #125394;
}

.asl-login-intro {
  margin: 10px 0 26px;
  font-size: 15px;
  line-height: 1.8;
  color: #31465f;
}

.asl-login-intro span {
  display: block;
  color: #334050;
}

.asl-login-form :deep(.el-form-item) {
  margin-bottom: 18px;
}

.asl-login-form :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 8px;
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 1px;
  color: #2c4661;
}

.asl-login-form :deep(.el-input__wrapper) {
  min-height: 46px;
  padding: 1px 14px;
  border-radius: 11px;
  background: rgba(228, 235, 245, 0.55);
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}

.asl-login-form :deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}

.asl-login-form :deep(.el-input__inner) {
  color: #125793;
  font-size: 15px;
}

.asl-login-form :deep(.el-input__inner::placeholder) {
  color: #323e4c;
}

.asl-field-icon {
  color: #21466b;
  font-size: 18px;
}

.asl-login-alert {
  margin: 2px 0 16px;
  border-radius: 10px;
}

.asl-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  height: 48px;
  margin-top: 3px;
  border: 1px solid #1d4ed8 !important;
  border-radius: 11px;
  background: #1d4ed8 !important;
  color: #ffffff !important;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.asl-submit :deep(span) {
  color: #ffffff !important;
}

.asl-submit:hover {
  border-color: #1e40af !important;
  background: #1e40af !important;
}

.asl-submit-icon {
  font-size: 17px;
}

.asl-login-hint {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(135, 171, 211, 0.48);
  color: #324051;
  font-size: 13px;
  line-height: 1.7;
}

.asl-hint-mark {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 7px;
  border-radius: 50%;
  background: #eff4f9;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.10);
}

.asl-login-foot {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 0 6px;
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 12px;
  letter-spacing: 0.8px;
  color: #2c3c4e;
}

@media (max-width: 1180px) {
  .asl-login-shell {
    grid-template-columns: minmax(0, 1.2fr) minmax(340px, 0.8fr);
    gap: 34px;
    width: min(1200px, calc(100vw - 48px));
  }
}

@media (max-width: 900px) {
  .asl-login-shell {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: min(720px, calc(100vw - 32px));
    padding: 22px 0 44px;
  }

  .asl-login-panel {
    order: 1;
  }

  .asl-login-cover {
    order: 2;
    margin-top: 20px;
  }

  .asl-login-card {
    max-width: 520px;
    margin: 0 auto;
  }

  .asl-login-foot {
    max-width: 520px;
    margin: 0 auto;
  }
}

@media (max-width: 480px) {
  .asl-login-card {
    padding: 22px 18px;
    border-radius: 20px;
  }

  .asl-login-card-top {
    margin-bottom: 18px;
  }

  .asl-login-intro {
    margin-bottom: 20px;
  }

  .asl-login-foot {
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
  }
}
</style>
