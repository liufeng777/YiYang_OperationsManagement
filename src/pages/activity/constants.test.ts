import assert from 'node:assert/strict'
import { test } from 'node:test'
import dayjs from 'dayjs'
import {
  resolveActivityTimeStatus,
  resolveDraftSaveStatus,
  toActivityTimestamp,
} from './constants.ts'

test('活动日期按自然日转换为开始日 00:00:00、结束日 23:59:59', () => {
  const value = dayjs('2026-11-30 15:26:38')

  assert.equal(
    toActivityTimestamp(value, 'start'),
    dayjs('2026-11-30 00:00:00').unix(),
  )
  assert.equal(
    toActivityTimestamp(value, 'end'),
    dayjs('2026-11-30 23:59:59').unix(),
  )
})

test('活动状态覆盖完整起止日期，且包含起止时刻', () => {
  const record = {
    start_date: dayjs('2026-11-30 12:30:40').unix(),
    end_date: dayjs('2026-12-01 01:02:03').unix(),
  }
  const start = dayjs('2026-11-30 00:00:00').unix()
  const end = dayjs('2026-12-01 23:59:59').unix()

  assert.equal(resolveActivityTimeStatus(record, start - 1).key, 'notStarted')
  assert.equal(resolveActivityTimeStatus(record, start).key, 'inProgress')
  assert.equal(resolveActivityTimeStatus(record, end).key, 'inProgress')
  assert.equal(resolveActivityTimeStatus(record, end + 1).key, 'ended')
})

test('已下架活动存为草稿时保持已下架状态', () => {
  assert.equal(resolveDraftSaveStatus(9), 9)
  assert.equal(resolveDraftSaveStatus(1), 1)
  assert.equal(resolveDraftSaveStatus(null), 1)
})
