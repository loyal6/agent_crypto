<script setup lang="ts">
import { computed } from 'vue'

type PrintColumn = {
  key: string
  label: string
  width?: string
}

const props = withDefaults(
  defineProps<{
    title: string
    meta?: string
    columns: PrintColumn[]
    rows: Record<string, unknown>[]
    total?: number
    maxRows?: number
  }>(),
  { meta: '', total: undefined, maxRows: 16 }
)

const visibleRows = computed(() => props.rows.slice(0, props.maxRows))
const totalCount = computed(() => props.total ?? props.rows.length)
</script>

<template>
  <section class="print-data">
    <h3>{{ title }}</h3>
    <p v-if="meta" class="print-meta">{{ meta }}</p>
    <table>
      <colgroup>
        <col v-for="column in columns" :key="column.key" :style="{ width: column.width || 'auto' }" />
      </colgroup>
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.key">{{ column.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, index) in visibleRows" :key="index">
          <td v-for="column in columns" :key="column.key">{{ row[column.key] ?? '—' }}</td>
        </tr>
      </tbody>
    </table>
    <p class="print-note">
      打印视图显示当前筛选结果的前 {{ visibleRows.length }} 条，共 {{ totalCount }} 条；完整数据请在系统中查看。
    </p>
  </section>
</template>

<style scoped>
.print-data {
  display: none;
}

@media print {
  .print-data {
    display: block;
    margin: 0 0 6mm;
    color: #000000;
    break-before: page;
    page-break-before: always;
  }

  .print-data h3 {
    margin: 0 0 2mm;
    font-size: 14pt;
    color: #000000;
  }

  .print-meta {
    margin: 0 0 2mm;
    font-size: 9.5pt;
    color: #000000;
  }

  .print-data table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 9pt;
    line-height: 1.35;
  }

  .print-data thead {
    display: table-header-group;
  }

  .print-data th {
    padding: 2.2mm 1.6mm;
    border: 1px solid #64748b;
    background: #e5e7eb !important;
    color: #000000;
    font-weight: 700;
    text-align: left;
    vertical-align: top;
  }

  .print-data td {
    padding: 1.8mm 1.6mm;
    border: 1px solid #94a3b8;
    color: #000000;
    vertical-align: top;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .print-data tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .print-note {
    margin: 2mm 0 0;
    font-size: 8.5pt;
    color: #000000;
  }
}
</style>
