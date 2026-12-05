<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElIcon, ElMessage } from 'element-plus'
import { Key, Link, Right } from '@element-plus/icons-vue'
import LoginBackdrop from '@/components/login/LoginBackdrop.vue'
import LoginCover from '@/components/login/LoginCover.vue'
import { useAuthStore } from '@/stores/auth'
import { DEFAULT_API_BASE } from '@/api/session'
import '@/styles/login-visual.css'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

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
  color: #eaf4ff;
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
  border: 1px solid rgba(108, 170, 255, 0.28);
  border-radius: 24px;
  background:
    linear-gradient(145deg, rgba(18, 38, 65, 0.9), rgba(7, 16, 31, 0.88)),
    rgba(7, 16, 31, 0.86);
  box-shadow:
    0 24px 80px rgba(0, 0, 0, 0.35),
    inset 0 1px 0 rgba(180, 219, 255, 0.12);
  backdrop-filter: blur(18px);
}

.asl-login-card::before {
  position: absolute;
  top: 0;
  left: 10%;
  width: 55%;
  height: 1px;
  content: '';
  background: linear-gradient(90deg, transparent, rgba(117, 191, 255, 0.85), transparent);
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
  font-size: 10px;
  letter-spacing: 1.3px;
  color: #7da4cc;
}

.asl-login-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #9fc8ef;
}

.asl-login-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #63e0bb;
  box-shadow: 0 0 12px rgba(99, 224, 187, 0.85);
}

.asl-login-mono {
  color: #5f80a4;
  font-size: 9px;
}

.asl-login-card h2 {
  margin: 0;
  font-size: clamp(24px, 2.2vw, 30px);
  font-weight: 650;
  letter-spacing: -0.4px;
  color: #f3f9ff;
}

.asl-login-intro {
  margin: 10px 0 26px;
  font-size: 13px;
  line-height: 1.8;
  color: #9bb1cb;
}

.asl-login-intro span {
  display: block;
  color: #7189a5;
}

.asl-login-form :deep(.el-form-item) {
  margin-bottom: 18px;
}

.asl-login-form :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 8px;
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 1px;
  color: #88a8c9;
}

.asl-login-form :deep(.el-input__wrapper) {
  min-height: 46px;
  padding: 1px 14px;
  border-radius: 11px;
  background: rgba(3, 11, 23, 0.62);
  box-shadow:
    inset 0 0 0 1px rgba(116, 161, 215, 0.23),
    0 1px 0 rgba(255, 255, 255, 0.02);
}

.asl-login-form :deep(.el-input__wrapper.is-focus) {
  box-shadow:
    inset 0 0 0 1px rgba(111, 186, 255, 0.72),
    0 0 0 3px rgba(72, 137, 225, 0.12);
}

.asl-login-form :deep(.el-input__inner) {
  color: #eef7ff;
  font-size: 13px;
}

.asl-login-form :deep(.el-input__inner::placeholder) {
  color: #5f7691;
}

.asl-field-icon {
  color: #76a6d5;
  font-size: 16px;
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
  border: 1px solid rgba(147, 203, 255, 0.35);
  border-radius: 11px;
  background: linear-gradient(100deg, #2e73d8, #4b8df0 52%, #6f69e8);
  box-shadow: 0 12px 30px rgba(35, 101, 207, 0.3);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.asl-submit:hover {
  border-color: rgba(188, 225, 255, 0.6);
  background: linear-gradient(100deg, #3c82e5, #5c9bf4 52%, #7e78f0);
}

.asl-submit-icon {
  font-size: 15px;
}

.asl-login-hint {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(103, 148, 199, 0.15);
  color: #6f88a5;
  font-size: 11px;
  line-height: 1.7;
}

.asl-hint-mark {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 7px;
  border-radius: 50%;
  background: #6eb8ff;
  box-shadow: 0 0 8px rgba(110, 184, 255, 0.7);
}

.asl-login-foot {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 0 6px;
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 9px;
  letter-spacing: 0.8px;
  color: #4f6d8d;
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
    font-size: 8px;
  }
}
</style>
