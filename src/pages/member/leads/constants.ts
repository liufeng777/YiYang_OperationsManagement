/**
 * 线索管理 - 枚举文案（列表页 / 详情 Drawer 共用）
 * 权威口径：《线索-前端对接与测试指南》§2（common/models/leads.go）
 */

/** 线索状态（指南 §2.1）：1-待跟进 2-跟进中 3-已转化 4-转化失败 9-流失；3/9 为终态，6 已废弃禁用 */
export const LEAD_STATUS_TEXT: Record<number, string> = {
  1: '待跟进',
  2: '跟进中',
  3: '已转化',
  4: '转化失败',
  9: '流失',
}

/** 来源类型（指南 §2.2） */
export const LEAD_SOURCE_TEXT: Record<number, string> = {
  1: '活动',
  2: '咨询',
  3: '预约',
  4: '线下新客户',
  5: '线下老客户',
  11: '自主注册',
  12: '朋友分享',
  13: '健管师引导',
  14: '客服引导',
  21: '从未活跃客户',
  22: '久未活跃客户',
}

/** 任务类型（指南 §2.3，转化条件由服务端按 task_type 自动判定） */
export const LEAD_TASK_TYPE_TEXT: Record<number, string> = {
  1: '未注册客户',
  2: '未绑定健康对象',
  3: '无健管师客户',
  4: '非活跃客户',
}

/** 跟进方式（跟进记录 action）：1-电话沟通 2-线上沟通 3-到院/到站接待 4-上门拜访 5-其他 */
export const LEAD_FOLLOWUP_TYPE_TEXT: Record<number, string> = {
  1: '电话沟通',
  2: '线上沟通',
  3: '到院/到站接待',
  4: '上门拜访',
  5: '其他',
}

/**
 * 流失原因枚举（标记流失弹窗下拉）
 * 前端按枚举提供选项，提交给后端的是选项文案字符串（reason 字段）
 */
export const LEAD_LOST_REASON_OPTIONS = [
  '暂无服务需求',
  '价格超出预期',
  '服务内容不匹配',
  '已选择其他机构',
  '多次联系未取得回应', '其他'
] as const

/** 流失原因类型（String 联合，直接作为 reason 传给后端） */
export type LeadLostReason = (typeof LEAD_LOST_REASON_OPTIONS)[number]

/** 流失原因下拉选项 */
export const LEAD_LOST_REASON_SELECT_OPTIONS = LEAD_LOST_REASON_OPTIONS.map((reason) => ({
  label: reason,
  value: reason,
}))
