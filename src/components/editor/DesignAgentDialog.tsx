'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Sparkles, Wand2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import { useAICapabilities } from '@/hooks/use-ai-capabilities'
import { ensureDocumentFonts } from '@/lib/fonts/loader'
import { exportPageToSVG } from '@/lib/svg-export'
import { uid, type PageData } from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'

type AgentStage = { name: string; ok: boolean; detail: string }

interface DesignAgentResult {
  outcome?: string
  pages?: PageData[]
  checks?: { passed?: boolean; failures?: string[] } | null
  briefConformance?: string[]
  warnings?: string[]
  report?: {
    modelCalls?: number
    revisionRounds?: number
    visualVerification?: string
    stages?: AgentStage[]
    spec?: { name?: string; format?: { width?: number; height?: number } }
  }
}

const SIZE_PRESETS = [
  { id: 'a4', label: 'A4 竖版', width: 1240, height: 1754 },
  { id: 'a3', label: 'A3 竖版', width: 1754, height: 2480 },
  { id: 'vertical', label: '竖版海报', width: 1080, height: 1920 },
  { id: 'landscape', label: '16:9 横版', width: 1920, height: 1080 },
  { id: 'square', label: '正方形', width: 1080, height: 1080 },
] as const

const EXAMPLES = [
  '设计一张高校校园文化活动海报，A4竖版。主标题为“青春逐梦”，副标题为“校园文化艺术节”，蓝白主色，学院风，简洁大气，层级清楚。',
  '设计一张医学健康科普海报，竖版。主题为“科学睡眠”，包含睡眠误区、改善建议和就医提示，使用医科蓝，留白充足，中文文字清晰。',
  '设计一张高校学术论坛主视觉，16:9横版。主题为“人工智能与未来医学”，科技蓝配色，突出主标题，适合会议大屏。',
]

export function DesignAgentDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const replaceCurrentPage = useEditorStore((s) => s.replaceCurrentPage)
  const appendPage = useEditorStore((s) => s.appendPage)
  const resizeDesign = useEditorStore((s) => s.resizeDesign)
  const { loaded: capabilitiesLoaded, designAgent, vision } = useAICapabilities()

  const [prompt, setPrompt] = useState('')
  const [sizeMode, setSizeMode] = useState('current')
  const [customWidth, setCustomWidth] = useState('')
  const [customHeight, setCustomHeight] = useState('')
  const [applyMode, setApplyMode] = useState<'replace' | 'append'>('replace')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DesignAgentResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  const selectedPreset = SIZE_PRESETS.find((item) => item.id === sizeMode)
  const targetWidth = sizeMode === 'current'
    ? width
    : sizeMode === 'custom'
      ? Number(customWidth)
      : selectedPreset?.width ?? width
  const targetHeight = sizeMode === 'current'
    ? height
    : sizeMode === 'custom'
      ? Number(customHeight)
      : selectedPreset?.height ?? height
  const pixelSizeMatch = prompt.match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/i)
  const dpiMatch = prompt.match(/\b(\d{2,4})\s*dpi\b/i)
  const dpiScale = dpiMatch ? Math.min(4, Math.max(0.48, Number(dpiMatch[1]) / 150)) : 1
  const validationWidth = pixelSizeMatch ? Number(pixelSizeMatch[1]) : Math.round(targetWidth * dpiScale)
  const validationHeight = pixelSizeMatch ? Number(pixelSizeMatch[2]) : Math.round(targetHeight * dpiScale)
  const hasNamedSize = /\bA[34]\b|\b16\s*:\s*9\b|\b1\s*:\s*1\b|竖版|竖向|竖屏|竖幅|横版|横向|宽屏|正方形|方形/i.test(prompt)
  const sizeValid = hasNamedSize || (
    Number.isInteger(validationWidth) && Number.isInteger(validationHeight)
    && validationWidth >= 200 && validationHeight >= 200
    && validationWidth <= 10000 && validationHeight <= 10000
  )

  const resultWidth = Number(result?.report?.spec?.format?.width) || width
  const resultHeight = Number(result?.report?.spec?.format?.height) || height
  const resultPages = result?.pages ?? []
  const passed = result?.outcome === 'passed' && resultPages.length > 0

  const finalPrompt = useMemo(() => {
    const trimmed = prompt.trim()
    const hasPixelDimensions = /\d{3,5}\s*[x×]\s*\d{3,5}/i.test(trimmed)
    const hasNamedSize = /\bA[34]\b|\b16\s*:\s*9\b|\b1\s*:\s*1\b|竖版|竖向|竖屏|竖幅|横版|横向|宽屏|正方形|方形/i.test(trimmed)
    if (!trimmed || hasPixelDimensions || hasNamedSize) return trimmed
    const dpiMatch = trimmed.match(/\b(\d{2,4})\s*dpi\b/i)
    const dpiScale = dpiMatch ? Math.min(4, Math.max(0.48, Number(dpiMatch[1]) / 150)) : 1
    const outputWidth = Math.round(targetWidth * dpiScale)
    const outputHeight = Math.round(targetHeight * dpiScale)
    return trimmed + '\n画布尺寸：' + outputWidth + '×' + outputHeight + ' px。请严格按照该尺寸生成。'
  }, [prompt, targetWidth, targetHeight])

  const previewSvgs = useMemo(() => {
    const pages = result?.pages ?? []
    return pages.map((page) => {
      try {
        return exportPageToSVG(page, resultWidth, resultHeight)
      } catch {
        return ''
      }
    })
  }, [result, resultWidth, resultHeight])

  useEffect(() => {
    const pages = result?.pages ?? []
    if (pages.length) ensureDocumentFonts(pages)
  }, [result])

  useEffect(() => () => controllerRef.current?.abort(), [])

  const close = (next: boolean) => {
    if (!next) {
      controllerRef.current?.abort()
      controllerRef.current = null
      setError(null)
      setResult(null)
    }
    onOpenChange(next)
  }

  const generate = async () => {
    if (prompt.trim().length < 8) {
      setError('请再补充一些设计信息，至少写明主题和基本风格。')
      return
    }
    if (!sizeValid) {
      setError('画布尺寸需为 200 至 8000 px 的整数。')
      return
    }

    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    setResult(null)

    try {
      const response = await fetch('/api/ai/design-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ prompt: finalPrompt, visual: true, maxRevisions: 3 }),
      })
      const data = await response.json().catch(() => ({})) as DesignAgentResult & { error?: string }
      if (!response.ok && !data.outcome) {
        throw new Error(data.error || 'AI 设计请求失败，请检查模型配置后重试。')
      }
      setResult(data)
      if (data.outcome !== 'passed') {
        setError(data.warnings?.[0] || '本次设计未通过完整检查。你可以调整提示词后重新生成。')
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      setError(err instanceof Error ? err.message : 'AI 设计请求失败。')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }

  const apply = () => {
    if (!passed) return
    const outWidth = resultWidth
    const outHeight = resultHeight
    const current = useEditorStore.getState()
    if (outWidth !== current.width || outHeight !== current.height) {
      resizeDesign(outWidth, outHeight)
    }

    const freshPages = resultPages.map((page) => ({
      ...page,
      id: uid('page'),
      elements: page.elements.map((element) => ({ ...element, id: uid(element.type) })),
    }))

    if (applyMode === 'replace') {
      const state = useEditorStore.getState()
      const currentPageId = state.pages[state.currentPage]?.id ?? uid('page')
      replaceCurrentPage({ ...freshPages[0], id: currentPageId })
      freshPages.slice(1).forEach((page) => appendPage(page))
    } else {
      freshPages.forEach((page) => appendPage(page))
    }

    toast({
      title: 'AI 设计已应用',
      description: freshPages.length + ' 页已加入画布，所有文字和图形均可继续编辑。',
    })
    close(false)
  }

  const stop = () => controllerRef.current?.abort()

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto rounded-[26px] bg-[#16181D] border-white/10 text-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <Sparkles size={19} className="text-[#02C0CC]" /> AI 设计生成器
          </DialogTitle>
          <DialogDescription className="text-white/60">
            输入中文需求，AI 将生成可编辑的矢量版式，并执行文字、尺寸、颜色和布局检查。
          </DialogDescription>
        </DialogHeader>

        {!capabilitiesLoaded ? (
          <div className="flex items-center gap-2 rounded-xl bg-white/5 p-4 text-sm text-white/65">
            <Loader2 size={16} className="animate-spin" /> 正在检查 AI 服务配置…
          </div>
        ) : !designAgent ? (
          <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-amber-100">
              <AlertCircle size={17} /> AI 设计服务尚未启用
            </div>
            <p className="text-sm leading-6 text-white/65">
              请在管理后台配置一个文本模型，并启用“AI 设计生成”。设计代理使用文本模型生成版式；视觉复核模型属于可选配置。
            </p>
            <a href="/admin/ai" className="inline-flex items-center rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/15">
              打开 AI 配置
            </a>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <section className="space-y-4">
              <div>
                <label htmlFor="design-agent-prompt" className="mb-2 block text-xs font-semibold text-white/70">
                  设计需求
                </label>
                <textarea
                  id="design-agent-prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="例如：为上海健康医学院设计一张A4竖版健康科普海报。主标题“科学睡眠”，副标题“睡得好，身体更健康”。医科蓝与白色，简洁大气，标题醒目，正文分区清晰。"
                  rows={8}
                  maxLength={2000}
                  className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3 text-sm leading-6 text-white outline-none placeholder:text-white/30 focus:border-[#02C0CC]/60"
                />
                <div className="mt-1 flex justify-between text-[11px] text-white/35">
                  <span>建议写明主标题、必须原样出现的文字（请用中文引号标出）、配色和风格。</span>
                  <span>{prompt.length}/2000</span>
                </div>
              </div>

              <div>
                <label htmlFor="design-agent-size" className="mb-2 block text-xs font-semibold text-white/70">
                  画布尺寸
                </label>
                <select
                  id="design-agent-size"
                  value={sizeMode}
                  onChange={(event) => setSizeMode(event.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#22252C] px-3 text-sm text-white outline-none"
                >
                  <option value="current">沿用当前画布（{width} × {height} px）</option>
                  {SIZE_PRESETS.map((item) => (
                    <option key={item.id} value={item.id}>{item.label}（{item.width} × {item.height} px）</option>
                  ))}
                  <option value="custom">自定义像素尺寸</option>
                </select>
                {sizeMode === 'custom' ? (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={200}
                      max={8000}
                      value={customWidth}
                      onChange={(event) => setCustomWidth(event.target.value)}
                      placeholder="宽度 px"
                      className="h-10 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-sm text-white outline-none"
                    />
                    <input
                      type="number"
                      min={200}
                      max={8000}
                      value={customHeight}
                      onChange={(event) => setCustomHeight(event.target.value)}
                      placeholder="高度 px"
                      className="h-10 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-sm text-white outline-none"
                    />
                  </div>
                ) : null}
                <p className="mt-1.5 text-[11px] text-white/40">
                  提示词中明确写出的像素尺寸、纸张规格或横竖版优先。应用时如尺寸变化，会同步调整当前设计的画布尺寸。
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-white/70">快速示例</p>
                <div className="flex flex-wrap gap-2">
                  {EXAMPLES.map((example, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => setPrompt(example)}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] text-white/65 hover:bg-white/10 hover:text-white"
                    >
                      {index === 0 ? '校园活动海报' : index === 1 ? '医学科普海报' : '16:9会议主视觉'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {busy ? (
                  <Button className="h-11 flex-1 rounded-xl bg-white/10 text-white hover:bg-white/15" onClick={stop}>
                    <X size={15} className="mr-1" /> 停止生成
                  </Button>
                ) : (
                  <Button className="h-11 flex-1 rounded-xl bg-gradient-to-r from-[#02C0CC] to-[#7630D7] text-white hover:opacity-90" onClick={() => void generate()}>
                    <Wand2 size={16} className="mr-1" /> 开始生成设计
                  </Button>
                )}
                <span className="text-[11px] text-white/35">最多 3 轮自动修正</span>
              </div>

              {error ? (
                <div className="rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-xs leading-5 text-rose-100" role="alert">
                  {error}
                </div>
              ) : null}
            </section>

            <section className="min-w-0 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white/70">设计预览</h3>
                {result ? (
                  <span className={cn(
                    'rounded-full px-2.5 py-1 text-[10px] font-semibold',
                    passed ? 'bg-emerald-400/15 text-emerald-300' : 'bg-amber-300/15 text-amber-200',
                  )}>
                    {passed ? '结构检查通过' : '需要调整'}
                  </span>
                ) : null}
              </div>

              {busy && !result ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] text-center">
                  <Loader2 size={26} className="animate-spin text-[#02C0CC]" />
                  <p className="text-sm font-semibold text-white/80">正在生成版式</p>
                  <p className="max-w-xs text-xs leading-5 text-white/40">正在提取需求、构建矢量元素并检查布局，通常需要一些时间。</p>
                </div>
              ) : previewSvgs.length ? (
                <div className="space-y-3">
                  {previewSvgs.map((svg, index) => (
                    <div key={index} className="overflow-hidden rounded-xl border border-white/10 bg-white p-2">
                      {svg ? (
                        <div
                          className="mx-auto max-h-[420px] [&_svg]:block [&_svg]:h-auto [&_svg]:max-h-[404px] [&_svg]:w-full"
                          dangerouslySetInnerHTML={{ __html: svg }}
                          role="img"
                          aria-label={'AI 生成设计第 ' + (index + 1) + ' 页预览'}
                        />
                      ) : (
                        <div className="p-8 text-center text-xs text-slate-500">预览暂不可用</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 text-center">
                  <Sparkles size={26} className="mb-3 text-white/20" />
                  <p className="text-sm text-white/55">生成结果会显示在这里</p>
                  <p className="mt-1 text-xs leading-5 text-white/30">应用后，标题、正文、色块和装饰图形都能单独编辑。</p>
                </div>
              )}

              {result?.report?.stages?.length ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-white/65">
                    <span>生成检查记录</span>
                    <span className="font-normal text-white/35">
                      {result.report.modelCalls ?? 0} 次模型调用 · {result.report.revisionRounds ?? 0} 轮修正
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {result.report.stages.slice(0, 6).map((stage, index) => (
                      <li key={index} className="flex gap-2 text-[11px] leading-4">
                        <span className={stage.ok ? 'text-emerald-300' : 'text-amber-200'}>{stage.ok ? '✓' : '!'}</span>
                        <span className="min-w-0 text-white/65">{stage.name}<span className="block text-white/35">{stage.detail}</span></span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {(result?.report?.visualVerification === 'unavailable' || result?.report?.visualVerification === 'unverified') ? (
                <p className="rounded-lg bg-amber-300/5 px-3 py-2 text-[11px] leading-5 text-amber-100/70">
                  结构检查已执行，但本次没有完成图像级审阅。请在发布前人工检查版面和字体。
                </p>
              ) : null}

              {(result?.checks?.failures?.length || result?.briefConformance?.length) ? (
                <div className="rounded-xl border border-amber-300/15 bg-amber-300/5 p-3">
                  <p className="mb-1 text-xs font-semibold text-amber-100/80">需要处理的检查项</p>
                  <ul className="space-y-1 text-[11px] leading-5 text-amber-100/65">
                    {[...(result?.checks?.failures ?? []), ...(result?.briefConformance ?? [])].slice(0, 8).map((failure, index) => (
                      <li key={index}>• {failure}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {result?.warnings?.length ? (
                <ul className="space-y-1 rounded-lg bg-white/[0.03] px-3 py-2 text-[11px] leading-5 text-white/45">
                  {result.warnings.slice(0, 4).map((warning, index) => <li key={index}>• {warning}</li>)}
                </ul>
              ) : null}
            </section>
          </div>
        )}

        {designAgent && result ? (
          <div className="flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-1 gap-2">
              <button
                type="button"
                onClick={() => setApplyMode('replace')}
                className={cn('rounded-lg border px-3 py-2 text-xs font-semibold', applyMode === 'replace' ? 'border-[#02C0CC]/70 bg-[#02C0CC]/10 text-white' : 'border-white/10 text-white/50')}
              >
                替换当前页
              </button>
              <button
                type="button"
                onClick={() => setApplyMode('append')}
                className={cn('rounded-lg border px-3 py-2 text-xs font-semibold', applyMode === 'append' ? 'border-[#02C0CC]/70 bg-[#02C0CC]/10 text-white' : 'border-white/10 text-white/50')}
              >
                添加为新页
              </button>
            </div>
            <Button variant="outline" className="h-10 border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => void generate()} disabled={busy}>
              <RefreshCw size={14} className="mr-1" /> 重新生成
            </Button>
            <Button className="h-10 bg-[#02C0CC] px-5 text-[#071418] hover:bg-[#23d3dc]" onClick={apply} disabled={!passed || busy}>
              <CheckCircle2 size={15} className="mr-1" /> 应用到画布
            </Button>
          </div>
        ) : null}

        {vision && designAgent ? (
          <p className="text-[10px] text-white/30">文本模型已连接，视觉复核模型也已配置。</p>
        ) : designAgent ? (
          <p className="text-[10px] text-white/30">文本模型已连接。视觉复核模型为可选项，未配置时仍会执行结构化检查。</p>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
