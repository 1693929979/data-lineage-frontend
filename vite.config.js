import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { conversationMockApiPlugin } from './src/mocks/viteConversationMockPlugin.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const useMockApi = env.VITE_USE_MOCK_API !== 'false'

  return { plugins: [vue(), ...(useMockApi ? [conversationMockApiPlugin()] : [])] }
})
