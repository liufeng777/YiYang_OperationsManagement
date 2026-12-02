/**
 * 活动管理 - 新建 / 编辑活动
 * 视觉对齐设计稿：左侧表单（基础信息 + 报名与参与设置 + 患者端展示详情 + 底部操作条）
 * 右侧患者端实时预览；参与机构配置抽屉（独立组件 components/InstitutionConfigDrawer）；患者端活动预览弹窗
 * 数据来源：GET/POST/PUT /v1/admin/activities（编辑 PUT 为全量覆盖）
 * 状态：普通草稿 → status=1；发布 → status=2；已下架未开始活动存草稿时保持 status=9
 */
import { useEffect, useState } from 'react'
import {
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Upload,
} from 'antd'
import {
  ArrowLeftOutlined,
  CheckOutlined,
  PlusOutlined,
} from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { useNavigate, useParams } from 'react-router-dom'
import PageContainer from '@/components/PageContainer'
import RichDetailEditor from '@/components/RichDetailEditor'
import RichDetailPreview, { isRichDetailEmpty } from '@/components/RichDetailPreview'
import PhonePreview from '@/components/PhonePreview'
import { activityApi, institutionApi } from '@/api'
import { useImageUpload } from '@/hooks'
import type { ActivityInstitutionConfig, ActivitySaveBody } from '@/api/modules/activity'
import type { InstitutionItem } from '@/api/modules/institution'
import InstitutionConfigDrawer, {
  toInstitutionConfigs,
  toInstitutionRows,
  type ActivityInstitutionRow,
} from '../components/InstitutionConfigDrawer'
import { canEditActivity, resolveDraftSaveStatus, toActivityTimestamp } from '../constants'
import './index.less'

/** 预览状态：正常报名 / 报名成功 / 名额已满 */
const previewStatusOptions = [
  { value: 'normal', title: '正常报名', desc: '展示“立即报名”按钮' },
  { value: 'success', title: '报名成功', desc: '展示报名成功结果' },
  { value: 'full', title: '名额已满', desc: '报名按钮置灰不可操作' },
]

const previewScopes = ['活动封面与基础信息', '多张详情长图及排序效果', '底部费用与报名操作栏']

/** 活动类型：后端数值 ↔ 表单中文标签（表单沿用了设计稿的中文选项） */
const activityTypeOptions = [
  { label: '社区活动', value: 1 },
  { label: '康养旅游', value: 2 },
  { label: '健康课堂', value: 3 },
  { label: '健康活动', value: 4 },
  { label: '其他', value: 5 },
] as const

/** 后端数值 → 表单标签 */
const typeValueToLabel = (value?: number) =>
  activityTypeOptions.find((item) => item.value === value)?.label ?? ''

/** 表单标签 → 后端数值（取不到时回退 1，调用处已由必填校验兜底） */
const labelToTypeValue = (label?: unknown) =>
  activityTypeOptions.find((item) => item.label === label)?.value ?? 1

/** 提交状态：1-存为草稿（未发布） 2-发布（已发布）9-已下架 */
const STATUS_DRAFT = 1
const STATUS_PUBLISHED = 2
const STATUS_UNPUBLISHED = 9

export default function ActivityCreate() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { uploading, upload } = useImageUpload()
  const params = useParams<{ id: string }>()
  const isEdit = !!params.id && params.id !== 'new'

  const [form] = Form.useForm()
  /** 编辑态详情加载中 */
  const [detailLoading, setDetailLoading] = useState(false)
  /** 提交中 */
  const [submitting, setSubmitting] = useState(false)
  const name = Form.useWatch('name', form) ?? ''
  const typeLabel = Form.useWatch('type', form) ?? ''
  const location = Form.useWatch('location', form) ?? ''
  const targetCrowd = Form.useWatch('target_crowd', form) ?? ''
  const feeType = Form.useWatch('feeType', form) ?? 'free'
  const activityStart = Form.useWatch('start_date', form) as Dayjs | undefined
  const activityEnd = Form.useWatch('end_date', form) as Dayjs | undefined

  /* ---- 报名时间限制：必须晚于当前时间，且结束不早于开始（不可选日期置灰 + 表单校验） ---- */

  /** 早于今天（整天已过）的日期不可选 */
  const disabledPastDate = (current: Dayjs) => current.endOf('day').valueOf() <= Date.now()

  /** 报名结束日期：同样不能早于今天，且不能早于报名开始日期（允许与开始同一天） */
  const disabledEndDate = (current: Dayjs) => {
    if (disabledPastDate(current)) return true
    if (!activityStart) return false
    return current.startOf('day').valueOf() < activityStart.startOf('day').valueOf()
  }

  /** 报名开始时间需晚于当前时间 */
  const validateStartDate = (_: unknown, value?: Dayjs) => {
    if (!value) return Promise.resolve()
    if (value.endOf('day').valueOf() <= Date.now()) {
      return Promise.reject(new Error('报名开始时间需晚于当前时间'))
    }
    return Promise.resolve()
  }

  /** 报名结束时间需晚于当前时间，且不能早于报名开始时间（允许同日） */
  const validateEndDate = (_: unknown, value?: Dayjs) => {
    if (!value) return Promise.resolve()
    if (value.endOf('day').valueOf() <= Date.now()) {
      return Promise.reject(new Error('报名结束时间需晚于当前时间'))
    }
    if (activityStart && value.startOf('day').valueOf() < activityStart.startOf('day').valueOf()) {
      return Promise.reject(new Error('报名结束时间不能早于报名开始时间'))
    }
    return Promise.resolve()
  }

  /** 参与机构（本地行，抽屉内编辑后回传） */
  const [institutions, setInstitutions] = useState<ActivityInstitutionRow[]>([])
  /** 机构池用于在抽屉外直接展示已配置机构名称 */
  const [institutionPool, setInstitutionPool] = useState<InstitutionItem[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewStatus, setPreviewStatus] = useState('normal')
  // 报名须知编辑入口暂时隐藏（切换按钮被注释），保留状态便于恢复
  const [noticeOpen] = useState(false)
  /** 封面预览地址（本地 objectURL 或服务器地址） */
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  /** 封面服务器地址（上传成功后写入 cover_url） */
  const [coverServerUrl, setCoverServerUrl] = useState('')
  /** 编辑态原始封面：无新上传时原值回写，避免写入失效地址 */
  const [originCoverUrl, setOriginCoverUrl] = useState('')
  /** 英文标题已从页面移除，编辑时保留原值避免全量覆盖清空 */
  const [originTitleEn, setOriginTitleEn] = useState('')
  /** 编辑态原始状态：用于控制草稿入口及保存后的发布状态 */
  const [originStatus, setOriginStatus] = useState<number | null>(null)
  /** 编辑态原始时间：用户清空日期时回退原值，避免被 0 覆盖 */
  const [originMeta, setOriginMeta] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  })
  /** 编辑态原始参与机构：PUT 全量覆盖下，机构场次 / 名额被清空时回退原值 */
  const [originInstitutions, setOriginInstitutions] = useState<
    ActivityInstitutionConfig[]
  >([])
  /** 图文详情（description）：富文本 ProseMirror JSON 字符串 */
  const [description, setDescription] = useState('')

  const totalCapacity = institutions.reduce((sum, item) => sum + (item.capacity || 0), 0)
  const feeText = feeType === 'free' ? '免费' : '付费'
  /** 新建及已下架且未开始的活动可「存为草稿」；编辑页进入前已校验活动进度 */
  const draftVisible = !isEdit || originStatus === STATUS_UNPUBLISHED

  /** 封面（cover_url）：本地预览 + 后台上传，成功后保存服务器地址 */
  const handleCoverUpload = async (file: File) => {
    await upload(file, {
      onLocalPreview: (localUrl) => setCoverUrl(localUrl),
      onUploaded: (url) => {
        setCoverServerUrl(url)
        setCoverUrl(url)
        message.success('封面已上传')
      },
      onError: () => setCoverServerUrl(originCoverUrl),
    })
    return Upload.LIST_IGNORE
  }

  /** 拉取机构池，补全编辑页已配置机构的名称与区域 */
  useEffect(() => {
    let cancelled = false
    institutionApi
      .getInstitutions({ page: 1, page_size: 1000 })
      .then((res) => {
        if (!cancelled) setInstitutionPool(res.list ?? [])
      })
      .catch(() => {
        if (!cancelled) setInstitutionPool([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!institutionPool.length) return
    const institutionMap = new Map(institutionPool.map((item) => [item.id, item]))
    setInstitutions((prev) => prev.map((row) => {
      const institution = institutionMap.get(Number(row.id))
      return {
        ...row,
        name: row.name || institution?.name || `机构 ${row.id}`,
        area: row.area || [institution?.city, institution?.district].filter(Boolean).join(' · '),
      }
    }))
  }, [institutionPool])

  /** 编辑态：拉取活动详情回填表单、封面、图文详情与承接机构 */
  useEffect(() => {
    if (!isEdit || !params.id) return
    let cancelled = false
    setDetailLoading(true)
    activityApi
      .getActivity(Number(params.id))
      .then((detail) => {
        if (cancelled) return
        if (!canEditActivity(detail)) {
          message.warning('当前发布状态或活动进度不支持编辑，已为您打开活动详情')
          navigate(`/activity/detail/${params.id}`, { replace: true })
          return
        }
        form.setFieldsValue({
          name: detail.title,
          type: typeValueToLabel(detail.activity_type),
          // 后端沿用 location 字段保存活动简介
          location: detail.location ?? '',
          target_crowd: detail.target_crowd ?? '',
          start_date: detail.start_date ? dayjs(detail.start_date * 1000) : undefined,
          end_date: detail.end_date ? dayjs(detail.end_date * 1000) : undefined,
          notice: '',
        })
        // 出参与入参字段名同为 cover_url
        setCoverUrl(detail.cover_url || null)
        setCoverServerUrl(detail.cover_url ?? '')
        setOriginCoverUrl(detail.cover_url ?? '')
        setOriginTitleEn(detail.title_en ?? '')
        setOriginStatus(detail.status ?? null)
        setOriginMeta({
          start: detail.start_date ?? 0,
          end: detail.end_date ?? 0,
        })
        setDescription(detail.description ?? '')
        // 记录原始机构，供 PUT 全量覆盖时对空值回退
        setOriginInstitutions(detail.institutions ?? [])
        setInstitutions(toInstitutionRows(detail.institutions))
      })
      .catch(() => {
        /* 拦截器已统一提示 */
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isEdit, params.id, form, message, navigate])

  /**
   * 提交：组装 ActivitySaveBody（契约见 api/modules/activity.ts）
   * 注意 PUT 为全量覆盖：表单未暴露的原封面需原值回写，避免清空后端数据
   */
  const buildPayload = (
    values: Record<string, unknown>,
    descriptionValue: string,
    statusValue: number,
  ): ActivitySaveBody => {
    const toSeconds = (value: unknown, fallback: number, boundary: 'start' | 'end') =>
      value ? toActivityTimestamp(value as Dayjs, boundary) : fallback
    return {
      title: String(values.name ?? ''),
      title_en: originTitleEn,
      activity_type: labelToTypeValue(values.type),
      description: descriptionValue,
      // 封面：使用上传接口返回的服务器地址（无新上传时沿用编辑态原值，避免写入失效地址）
      cover_url: coverServerUrl || originCoverUrl,
      location: String(values.location ?? '').trim(),
      target_crowd: String(values.target_crowd ?? '').trim(),
      start_date: toSeconds(values.start_date, originMeta.start, 'start'),
      end_date: toSeconds(values.end_date, originMeta.end, 'end'),
      // 状态：普通草稿传 1，已下架活动存草稿传 9，发布传 2
      status: statusValue,
      // 参与机构：抽屉回传的本地行 → 契约 institutions[]（空值回退原配置）
      institutions: toInstitutionConfigs(institutions, originInstitutions),
    }
  }

  /**
   * 提交活动
   * @param statusValue 1-存为草稿（允许暂不配置参与机构）；2-发布（要求至少一家参与机构）
   */
  const submitActivity = async (statusValue: number) => {
    if (uploading) {
      message.warning('图片上传中，请等待上传完成后再保存')
      return
    }
    const isDraft = statusValue === STATUS_DRAFT
    let values: Record<string, unknown>
    try {
      values = (await form.validateFields()) as Record<string, unknown>
    } catch {
      message.warning('请检查表单提示项：必填信息与报名起止时间')
      return
    }
    if (!isDraft && institutions.length === 0) {
      message.warning('请先配置参与机构：需至少配置一家')
      return
    }
    const saveStatus = isDraft ? resolveDraftSaveStatus(originStatus) : statusValue
    const payload = buildPayload(values, description, saveStatus)
    setSubmitting(true)
    try {
      if (isEdit && params.id) {
        await activityApi.updateActivity(Number(params.id), payload)
        message.success(isDraft ? '已存为草稿' : '活动已更新')
      } else {
        await activityApi.createActivity(payload)
        message.success(isDraft ? '已存为草稿' : '活动已发布')
      }
      navigate('/activity')
    } catch {
      /* 错误提示由 request 拦截器统一处理 */
    } finally {
      setSubmitting(false)
    }
  }

  /** 患者端手机预览；status 控制底部报名按钮状态 */
  const renderPhonePreview = (status: string = 'normal') => (
    <div className="phone-preview">
      <PhonePreview
        title="活动详情"
        footer={
          <div className="phone-preview__footer">
            <div>
              <span>活动费用</span>
              <strong>{feeText}</strong>
            </div>
            {status === 'full' ? (
              <button type="button" disabled>
                名额已满
              </button>
            ) : (
              <button type="button">{status === 'success' ? '已报名' : '立即报名'}</button>
            )}
          </div>
        }
      >
        <div className={`phone-preview__hero${coverUrl ? ' has-cover' : ''}`}>
          {coverUrl && <img src={coverUrl} alt="活动封面" />}
          <strong>{name || '秋日康养游园会'}</strong>
          <span>{location || '健康相伴 · 乐享秋日好时光'}</span>
        </div>
        <div className="phone-preview__tags">
          <em>{typeLabel || '社区活动'}</em>
          <em>{institutions.length} 家机构可选</em>
        </div>
        <div className="phone-preview__info">
          <p className='phone-preview__info__title'>选择机构后展示对应活动时间</p>
          <p className='phone-preview__info__label'>{institutions.length} 家参与机构可选 · 共承接 {totalCapacity} 人</p>
          <p className='phone-preview__info__highlight'>适合 {targetCrowd || '60 岁以上长者'} · {feeText}</p>
        </div>
        {isRichDetailEmpty(description) ? (
          <div className="phone-preview__image phone-preview__image--cream">
            <em>图文详情</em>
            <strong>编辑图文详情后在此展示</strong>
            <span>支持图片、标题、列表等富文本排版</span>
          </div>
        ) : (
          <div className="phone-preview__detail">
            <RichDetailPreview value={description} />
          </div>
        )}
        {status === 'success' && (
          <div className="phone-preview__success">
            <CheckOutlined /> 报名成功，已为您预留名额
          </div>
        )}
      </PhonePreview>
    </div>
  )

  return (
    <PageContainer
      fixed
      title={isEdit ? '编辑活动' : '新建活动'}
      description="单页面配置活动信息、参与机构和患者端详情图片"
      extra={
        <Button
          color="primary" variant='outlined'
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/activity')}
        >
          返回活动列表
        </Button>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          type: '社区活动',
          feeType: 'free',
        }}
        style={{height: '100%'}}
      >
        <div className="activity-create">
          <div className='activity-create-left'>
            <div className="activity-create-form">
              <Card variant="borderless" className="create-card basic-card">
                <h3>活动基础信息<span>患者端结构化展示</span></h3>
                <div className='create-card__basicInfo'>
                  <div className='create-card__basicInfo__left'>
                    <div className="form-grid form-grid--two">
                      <Form.Item
                        name="name"
                        label="活动名称"
                        rules={[{ required: true, message: '请输入活动名称' }]}
                      >
                        <Input placeholder="请输入活动名称" />
                      </Form.Item>
                      <Form.Item
                        name="type"
                        label="活动类型"
                        rules={[{ required: true, message: '请选择活动类型' }]}
                      >
                        <Select
                          options={activityTypeOptions.map((item) => ({
                            label: item.label,
                            value: item.label,
                          }))}
                        />
                      </Form.Item>
                    </div>

                    <Form.Item name="location" label="活动简介">
                      <Input
                        maxLength={20}
                        showCount
                        placeholder="请输入活动简介，最多 20 字"
                      />
                    </Form.Item>
                  </div>
                  {/* <div className='create-card__basicInfo__right'>
                    <Form.Item label="活动封面" className="create-cover">
                      <Upload accept="image/*" showUploadList={false} beforeUpload={handleCoverUpload}>
                        <button type="button" className={`create-upload${coverUrl ? ' has-image' : ''}`}>
                          {coverUrl ? (
                            <img src={coverUrl} alt="活动封面" />
                          ) : (
                            <>
                              <PlusOutlined />
                              <span>上传 750 × 560px</span>
                            </>
                          )}
                        </button>
                      </Upload>
                    </Form.Item>
                  </div> */}
                </div>
              </Card>

              <Card variant="borderless" className="create-card">
                <h3>报名与参与设置<span>活动内容统一配置；各机构独立设置活动时间和承接人数</span></h3>
                <div className="form-grid form-grid--four">
                  <Form.Item
                    name="start_date"
                    label={<span>报名开始</span>}
                    rules={[
                      { required: true, message: '请选择报名开始日期' },
                      { validator: validateStartDate },
                    ]}
                  >
                    <DatePicker
                      placeholder="选择开始日期"
                      style={{ width: '100%' }}
                      disabledDate={disabledPastDate}
                    />
                  </Form.Item>
                  <Form.Item
                    name="end_date"
                    label={<span>报名结束</span>}
                    dependencies={['start_date']}
                    rules={[
                      { required: true, message: '请选择报名结束日期' },
                      { validator: validateEndDate },
                    ]}
                  >
                    <DatePicker
                      placeholder="选择结束日期"
                      style={{ width: '100%' }}
                      disabledDate={disabledEndDate}
                    />
                  </Form.Item>
                  <Form.Item name="target_crowd" label="适用人群">
                    <Input placeholder="如 60 岁以上长者" />
                  </Form.Item>
                  <Form.Item
                    name="feeType"
                    label="收费方式"
                    rules={[{ message: '请选择收费方式' }]}
                  >
                    <Select
                      disabled
                      options={[
                        { label: '免费', value: 'free' },
                        { label: '付费', value: 'paid' },
                      ]}
                    />
                  </Form.Item>
                </div>
                <div className="create-config">
                  <div className="create-config__bar">
                    <strong>已配置 {institutions.length} 家参与机构 · 总承接 {totalCapacity} 人</strong>
                    {institutions.length > 0 ? (
                      <div className="create-config__names" aria-label="已配置参与机构">
                        {institutions.map((item) => (
                          <span key={item.id}>{item.name || `机构 ${item.id}`}</span>
                        ))}
                      </div>
                    ) : (
                      <span>尚未配置机构，发布后用户可选择参与机构报名</span>
                    )}
                    <span>总名额由各机构承接人数自动汇总</span>
                  </div>
                  <Button type="primary" onClick={() => setDrawerOpen(true)}>
                    {institutions.length > 0 ? '调整参与机构' : '配置参与机构'}
                  </Button>
                </div>
              </Card>

              <Card variant="borderless" className="create-card">
                <h3>患者端展示详情</h3>
                <div className="patient-detail">
                  <div className="patient-detail__field patient-detail__cover">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="patient-detail__label">活动封面</span>
                      <p className="patient-detail__tip">建议尺寸 750×560，展示于患者端活动详情页顶部。</p>
                    </div>
                    <Upload
                      listType="picture-card"
                      accept="image/*"
                      showUploadList={false}
                      disabled={uploading}
                      beforeUpload={handleCoverUpload}
                    >
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt="活动封面"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
                        />
                      ) : (
                        <div>
                          <PlusOutlined />
                          <div style={{ marginTop: 8 }}>上传封面</div>
                        </div>
                      )}
                    </Upload>
                  </div>
                  <RichDetailEditor label="图文详情" value={description} onChange={setDescription} />
                </div>
              </Card>
            </div>          
            <Card variant="borderless" className="create-card create-card--footer">
                  <div className="create-footer">
                    <Button onClick={() => setPreviewOpen(true)}>手机预览</Button>
                    {/* 已下架且未开始的活动存为草稿后仍保持已下架，可继续重新发布 */}
                    {draftVisible && (
                      <Button
                        onClick={() => void submitActivity(STATUS_DRAFT)}
                        disabled={submitting || detailLoading || uploading}
                      >
                        存为草稿
                      </Button>
                    )}
                    <Button
                      icon={<CheckOutlined />}
                      type="primary"
                      loading={submitting || detailLoading}
                      disabled={uploading}
                      onClick={() => void submitActivity(STATUS_PUBLISHED)}
                    >
                      {
                        originStatus === STATUS_UNPUBLISHED ? '重新发布' : (isEdit && originStatus !== STATUS_DRAFT ? '保存活动' : '发布活动')
                      }
                    </Button>
                  </div>
                {noticeOpen && (
                  <Form.Item name="notice" className="create-notice">
                    <Input.TextArea rows={3} placeholder="将展示在患者端报名确认页" />
                  </Form.Item>
                )}
            </Card>
          </div>

          <div className="activity-create__preview">
            <Card variant="borderless" className="create-preview">
              <h3>患者端实时预览<span>详情图片按 750px 等比缩放</span></h3>
              {renderPhonePreview()}
            </Card>
          </div>
        </div>
      </Form>

      <InstitutionConfigDrawer
        open={drawerOpen}
        value={institutions}
        activityStart={activityStart}
        activityEnd={activityEnd}
        onClose={() => setDrawerOpen(false)}
        onSubmit={(rows) => {
          setInstitutions(rows)
          setDrawerOpen(false)
          message.success('参与机构配置已更新')
        }}
      />

      <Modal
        open={previewOpen}
        width={920}
        footer={null}
        onCancel={() => setPreviewOpen(false)}
        title={
          <div className="preview-modal__title">
            <h3>患者端活动预览</h3>
            <p>预览内容不会产生真实报名数据</p>
          </div>
        }
      >
        <div className="preview-modal">
          <div className="preview-modal__left">
            <p className="preview-modal__caption">完整页面预览 · 可上下滚动查看详情长图</p>
            {renderPhonePreview(previewStatus)}
          </div>
          <div className="preview-modal__panel">
            <h4>预览状态</h4>
            <p className="preview-modal__aux">切换患者端关键结果状态</p>
            <Radio.Group
              className="preview-status"
              value={previewStatus}
              onChange={(event) => setPreviewStatus(event.target.value)}
            >
              {previewStatusOptions.map((item) => (
                <Radio key={item.value} value={item.value} className="preview-status__item">
                  <strong>{item.title}</strong>
                  <span>{item.desc}</span>
                </Radio>
              ))}
            </Radio.Group>
            <h4>预览范围</h4>
            <ul className="preview-scope">
              {previewScopes.map((item) => (
                <li key={item}>
                  <CheckOutlined />
                  {item}
                </li>
              ))}
            </ul>
            <div className="preview-modal__tip">
              <strong>仅用于展示检查</strong>
              <p>预览中的报名操作不会生成订单、报名记录或协作工单。</p>
            </div>
            <Button type="primary" block size="large" onClick={() => setPreviewOpen(false)}>
              关闭预览
            </Button>
          </div>
        </div>
      </Modal>
    </PageContainer>
  )
}
