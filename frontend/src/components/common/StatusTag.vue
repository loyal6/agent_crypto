<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ status: string | null | undefined }>()

const labels: Record<string, string> = {
  EXECUTED: '执行完成',
  ALLOWED: '授权通过',
  PENDING: '授权处理中',
  DENIED: '已拒绝',
  FAILED: '执行失败',
  OUTCOME_UNKNOWN: '结果未知',
  VERIFIED: '完整',
  TAMPERED: '被篡改',
  MISSING: '缺失',
  UNANCHORED: '未锚定',
  INVALID_CHECKPOINT: '检查点无效',
  allow: '允许',
  deny: '拒绝',
  pending: '待授权',
  result: '结果'
}

const types: Record<string, 'success' | 'primary' | 'info' | 'danger' | 'warning'> = {
  EXECUTED: 'success',
  ALLOWED: 'primary',
  PENDING: 'info',
  DENIED: 'danger',
  FAILED: 'warning',
  OUTCOME_UNKNOWN: 'warning',
  VERIFIED: 'success',
  TAMPERED: 'danger',
  MISSING: 'info',
  UNANCHORED: 'warning',
  INVALID_CHECKPOINT: 'danger',
  allow: 'success',
  deny: 'danger',
  pending: 'info',
  result: 'primary'
}

const text = computed(() => (props.status ? labels[props.status] || props.status : '未知'))
const type = computed<'success' | 'primary' | 'info' | 'danger' | 'warning'>(() =>
  props.status ? types[props.status] || 'info' : 'info'
)
</script>

<template>
  <el-tag :type="type" size="small" effect="dark" round>{{ text }}</el-tag>
</template>
