import { createApp } from 'vue'
import { createPinia } from 'pinia'
import {
  ElAlert,
  ElAside,
  ElButton,
  ElCard,
  ElCol,
  ElContainer,
  ElDescriptions,
  ElDescriptionsItem,
  ElDialog,
  ElDivider,
  ElDrawer,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElHeader,
  ElInput,
  ElMain,
  ElMenu,
  ElMenuItem,
  ElOption,
  ElRow,
  ElSelect,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import App from './App.vue'
import router from './router'
import './styles/global.css'

document.documentElement.classList.add('dark')

const app = createApp(App)
const components = [
  ElAlert, ElAside, ElButton, ElCard, ElCol, ElContainer, ElDescriptions,
  ElDescriptionsItem, ElDialog, ElDivider, ElDrawer, ElEmpty, ElForm, ElFormItem,
  ElHeader, ElInput, ElMain, ElMenu, ElMenuItem, ElOption, ElRow, ElSelect,
  ElSkeleton, ElTable, ElTableColumn, ElTag
]
for (const component of components) {
  app.component(component.name as string, component)
}

app.use(createPinia()).use(router).mount('#app')
