/**
 * 应用根组件：antd 主题 + 路由
 */
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
// HashRouter：后台部署在子目录（如 /admin/）时无需服务器配置子路由回退，刷新任意页面都不会 404
import { HashRouter } from 'react-router-dom'
import antdTheme from '@/config/antdTheme'
import AppRouter from '@/router'

dayjs.locale('zh-cn')

export default function App() {
  return (
    <ConfigProvider locale={zhCN} theme={antdTheme}>
      <AntdApp>
        <HashRouter>
          <AppRouter />
        </HashRouter>
      </AntdApp>
    </ConfigProvider>
  )
}
