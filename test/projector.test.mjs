/**
 * Deterministic test for the Host projection rules.
 *
 * Run with: npm test
 * No DSH installation needed: the two injected services are stubbed with the
 * REAL async contracts, so a sync regression fails here instead of in DSH.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apply, inject } from '../index.js'

const events = [
  { type: 'turn/start', seq: 1, time: 1000, data: { turn: 1 } },
  { type: 'user/message', seq: 2, time: 1001, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '真实用户问题' }] } },
  { type: 'user/message', seq: 3, time: 1002, data: { source: { kind: 'agent-instructions' }, content: [{ type: 'text', text: '注入上下文不应成为卡片' }] } },
  { type: 'assistant/message', seq: 4, time: 1003, data: { turn: 1, message: { content: [{ type: 'text', text: '这是回答' }] } } },
  { type: 'user/message', seq: 5, time: 1004, data: { source: { kind: 'runtime-context' }, content: [{ type: 'text', text: '运行时上下文也不应成为卡片' }] } },
  { type: 'turn/end', seq: 6, time: 1005, data: { turn: 1, reason: 'completed' } },
]

let route
const ctx = {
  sessionQuery: {
    // Real contract: Promise<SessionRecord[]>, record.header.id.
    listSessions: async () => [
      { header: { id: 's1', createdAt: 1000, cwd: '/workspace' } },
      { header: { id: 'sub', createdAt: 1000, origin: 'subagent' } },
      { header: { id: 's3', createdAt: 1000, cwd: '/workspace' } },
    ],
    // Real contract: Promise<SessionLogSnapshot>, events under snapshot.events.
    readSession: async (id) => ({ session: { id }, inheritedEventCount: 0, events }),
    // Real contract: Promise<SessionTitleObservationResult[]> (allSettled style).
    readTitleSnapshots: async () => [
      {
        sessionId: 's1',
        status: 'fulfilled',
        value: { session: { id: 's1' }, title: { title: '测试会话标题' } },
      },
      { sessionId: 's3', status: 'rejected', reason: new Error('title fold failed') },
    ],
  },
  connection: {
    fetch: {
      register: (registration) => { route = registration },
    },
  },
}

assert.ok(inject.includes('sessionQuery'), 'inject 应声明 sessionQuery')
assert.ok(inject.includes('connection'), 'inject 应声明 connection')

apply(ctx)
assert.ok(route, 'Host 应注册 fetch 路由')
assert.equal(route.path, '/api/branch-canvas/sessions')
assert.deepEqual(route.methods, ['GET'])

const response = await route.fetch()
assert.equal(response.status, 200, '异步契约下路由必须返回 200，不能是 500')
const body = await response.json()
assert.equal(body.sessions.length, 2, '子代理会话必须跳过')
const session = body.sessions[0]
const fallbackSession = body.sessions[1]

assert.equal(session.id, 's1')
assert.equal(session.title, '测试会话标题', '标题取自 fulfilled 条目的 value.title.title')
assert.equal(fallbackSession.title, '真实用户问题', 'rejected 条目应回退到首句')
assert.equal(session.cards.length, 2, '只投影用户原话与回答')
assert.ok(!JSON.stringify(body).includes('注入上下文不应成为卡片'), '注入轮不得成为卡片')
assert.ok(!JSON.stringify(body).includes('运行时上下文也不应成为卡片'), '运行时上下文不得成为卡片')
assert.equal(session.cards[0].role, 'user')
assert.equal(session.cards[1].role, 'assistant')
assert.equal(session.cards[0].turn, 1, '轮次来自 turn/start')
assert.equal(session.cards[0].forkAt, 2, '用户卡片的切点就是该句 user/message 的 seq')
assert.equal(session.cards[1].forkAt, 6, '回答卡片的切点是该轮 turn/end 的 seq')
assert.ok(session.cards.every((card) => card.sessionId === 's1'))
assert.ok(session.cards.every((card) => Number.isInteger(card.forkAt)), '每张卡片都必须带可分叉的整数切点')
assert.equal(body.total, 3)
assert.equal(body.limit, 40)
assert.equal(body.eventLimit, 240)

const clientSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
assert.ok(clientSource.includes('data-fork'), '卡片必须渲染分叉入口')
assert.ok(clientSource.includes('sessionsSvc.fork'), '客户端必须调用原生 ctx.sessions.fork')
assert.ok(clientSource.includes('atSeq: node.forkAt'), '分叉必须传入投影给出的精确切点')
assert.ok(clientSource.includes('increaseTitle: true'), '与原生聊天 UI 一致：子会话标题递增')
assert.ok(clientSource.includes('onCreated: (childId) => openSession(childId)'), '创建后打开新分支')
assert.ok(clientSource.includes('const STEP_X = CARD_W + 34'), '主干卡片必须横向排列')
assert.ok(clientSource.includes('vcurve(x1, y1, x2, y2'), '分叉必须向下连线')
assert.ok(clientSource.includes('setActiveId(session.id)'), '左列点击必须切换当前任务')
assert.ok(clientSource.includes('layout(data.sessions || [], activeId)'), '画布只渲染当前任务及其分叉')
assert.ok(clientSource.includes('const CARD_W = 300'), '卡片必须放大')
assert.ok(!clientSource.includes('COL_W'), '旧的纵向堆叠布局必须移除')
assert.ok(clientSource.includes('function initialView() { centerAt(0.5) }'), '初始缩放固定为 50%')
assert.ok(clientSource.includes('setTimeout(initialView, 40)'), '加载后套用 50% 初始视图')
assert.ok(clientSource.includes('useEffect(() => { paint() }, [data, revision, term, selected, busyId, activeId])'), '交互重绘不改缩放')

console.log('projector: all assertions passed')
