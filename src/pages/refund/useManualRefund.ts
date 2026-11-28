import { useCallback } from 'react'
import { App } from 'antd'
import { refundApi } from '@/api'
import type { RefundItem } from '@/api/modules/refund'

/** 人工重试渠道退款：列表与详情页共用确认交互和成功刷新逻辑 */
export default function useManualRefund(onSuccess: () => void | Promise<void>) {
  const { message, modal } = App.useApp()

  return useCallback(
    (refund: RefundItem) => {
      modal.confirm({
        title: '确认人工退款？',
        content: `将为退款单 ${refund.refund_no} 重新发起渠道退款，是否继续？`,
        okText: '确认退款',
        cancelText: '取消',
        onOk: async () => {
          await refundApi.manualRefund(refund.refund_id)
          message.success('人工退款已发起')
          await onSuccess()
        },
      })
    },
    [message, modal, onSuccess],
  )
}
