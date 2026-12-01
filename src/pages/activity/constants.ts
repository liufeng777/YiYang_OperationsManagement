import dayjs, { type Dayjs } from 'dayjs'
import type { ActivityItem } from '@/api/modules/activity'

/** 发布状态：仅由后端 status 决定，不与活动时间或报名名额混算。 */
export const activityStatusText: Record<number, string> = {
  1: '未发布',
  2: '已发布',
  9: '已下架',
}

const activityStatusTone: Record<number, string> = {
  1: 'warning',
  2: 'success',
  9: 'cancel',
}

export const activityTypeText: Record<number, string> = {
  1: '社区活动',
  2: '康养旅游',
  3: '健康课堂',
  4: '健康活动',
  5: '其他',
}

export function resolveActivityStatus(
  record: Pick<ActivityItem, 'status'>,
): { label: string; className: string } {
  return {
    label: activityStatusText[record.status] ?? '未知',
    className: `status--${activityStatusTone[record.status] ?? 'cancel'}`,
  }
}

export type ActivityTimeStatus = 'notStarted' | 'inProgress' | 'ended'

const activityTimeStatusOptions: Array<{
  value: ActivityTimeStatus
  label: string
  className: string
}> = [
  { value: 'notStarted', label: '未开始', className: 'status--info' },
  { value: 'inProgress', label: '进行中', className: 'status--success' },
  { value: 'ended', label: '已结束', className: 'status--cancel' },
]

/** 活动日期转换为秒级时间戳：开始日 00:00:00，结束日 23:59:59。 */
export function toActivityTimestamp(value: Dayjs, boundary: 'start' | 'end'): number {
  return (boundary === 'start' ? value.startOf('day') : value.endOf('day')).unix()
}

/** 活动状态按自然日计算，当前时间等于开始或结束时刻时也属于进行中。 */
export function resolveActivityTimeStatus(
  record: Pick<ActivityItem, 'start_date' | 'end_date'>,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): { key: ActivityTimeStatus; label: string; className: string } {
  const startSeconds = record.start_date
    ? toActivityTimestamp(dayjs(record.start_date * 1000), 'start')
    : 0
  const endSeconds = record.end_date
    ? toActivityTimestamp(dayjs(record.end_date * 1000), 'end')
    : 0
  const key: ActivityTimeStatus = startSeconds && nowSeconds < startSeconds
    ? 'notStarted'
    : endSeconds && nowSeconds > endSeconds
      ? 'ended'
      : 'inProgress'
  const status = activityTimeStatusOptions.find((item) => item.value === key)!
  return { key, label: status.label, className: status.className }
}

/** 未发布可编辑；已下架仅未开始时可编辑；已发布一律只读。 */
export function canEditActivity(
  record: Pick<ActivityItem, 'status' | 'start_date' | 'end_date'>,
): boolean {
  return record.status === 1 || (
    record.status === 9 && resolveActivityTimeStatus(record).key === 'notStarted'
  )
}

/** 已下架活动存为草稿时保留下架状态，避免被普通草稿状态覆盖。 */
export function resolveDraftSaveStatus(originStatus: number | null): number {
  return originStatus === 9 ? 9 : 1
}

/** UTC 秒 → 日期文案：当年只显示「MM-DD」，跨年显示「YYYY-MM-DD」；缺值显示 -。 */
export function formatActivityDate(
  seconds?: number,
  nowYear: number = dayjs().year(),
): string {
  if (!seconds) return '-'
  const value = dayjs(seconds * 1000)
  return value.year() === nowYear ? value.format('MM-DD') : value.format('YYYY-MM-DD')
}
