<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { DEFAULT_API_BASE } from '@/api/session'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const baseUrl = ref(auth.baseUrl || DEFAULT_API_BASE)
const token = ref('')
const localError = ref('')

async function submit(): Promise<void> {
  localError.value = ''
  if (!token.value.trim()) {
    localError.value = '请输入本地 API Token'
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
    <div class="login-brand">
      <div class="brand-mark">ASL</div>
      <h1>Agent Security Lab</h1>
      <p>签名能力令牌 · Gateway 强制授权 · 可验证审计</p>
      <ul>
        <li>令牌仅保存在当前页面内存，刷新后需重新输入</li>
        <li>后端默认只监听 127.0.0.1:8000</li>
        <li>受保护接口全部走 Bearer Token</li>
      </ul>
    </div>

    <el-card class="login-card" shadow="never">
      <template #header>
        <div class="card-title">连接本地后端</div>
      </template>
      <el-form label-position="top" @submit.prevent="submit">
        <el-form-item label="API Base URL">
          <el-input v-model="baseUrl" placeholder="http://127.0.0.1:8000" />
        </el-form-item>
        <el-form-item label="Local API Token">
          <el-input
            v-model="token"
            type="password"
            show-password
            placeholder="data/api/local_api_token 或 ASL_API_TOKEN"
            @keyup.enter="submit"
          />
        </el-form-item>
        <el-alert v-if="localError" :title="localError" type="error" :closable="false" show-icon />
        <el-button class="submit" type="primary" :loading="auth.loading" @click="submit">
          连接并进入
        </el-button>
      </el-form>
      <p class="hint">
        Token 位置：项目根目录 <code>data/api/local_api_token</code>，或后端启动时的
        <code>ASL_API_TOKEN</code>。它不会写入 localStorage 或构建变量。
      </p>
    </el-card>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1fr 420px;
  gap: 48px;
  align-items: center;
  padding: 8vh 8vw;
  background: radial-gradient(circle at 15% 20%, #16233b 0, #0c1220 55%, #080c15 100%);
  color: #e8eefb;
}
.login-brand h1 {
  margin: 18px 0 8px;
  font-size: 30px;
  letter-spacing: 0.4px;
}
.login-brand p {
  color: #9fb0cc;
  margin: 0 0 22px;
}
.login-brand ul {
  color: #8296b5;
  font-size: 13px;
  line-height: 1.9;
  padding-left: 18px;
}
.brand-mark {
  width: 54px;
  height: 54px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  font-weight: 700;
  letter-spacing: 1px;
  background: linear-gradient(135deg, #2f6fed, #7a5af8);
}
.login-card {
  border-radius: 14px;
}
.card-title {
  font-weight: 600;
}
.submit {
  width: 100%;
  margin-top: 14px;
}
.hint {
  margin: 16px 0 0;
  color: #7a879c;
  font-size: 12px;
  line-height: 1.7;
}
.hint code {
  background: #f2f5fa;
  padding: 1px 4px;
  border-radius: 4px;
}
@media (max-width: 900px) {
  .login-page {
    grid-template-columns: 1fr;
    gap: 24px;
    padding: 6vh 6vw;
  }
}
</style>
