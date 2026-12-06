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
assert.ok(clientSource.includes('layout(scoped, activeId)'), '画布只渲染当前任务及其分叉')
assert.ok(clientSource.includes('const CARD_W = 300'), '卡片必须放大')
assert.ok(!clientSource.includes('COL_W'), '旧的纵向堆叠布局必须移除')
assert.ok(clientSource.includes('function initialView() { centerAt(0.5) }'), '初始缩放固定为 50%')
assert.ok(clientSource.includes('setTimeout(initialView, 40)'), '加载后套用 50% 初始视图')
assert.ok(clientSource.includes('useEffect(() => { paint() }, [data, revision, term, selected, busyId, activeId, workspace])'), '交互重绘不改缩放')
assert.ok(clientSource.includes('function groupByWorkspace(sessions)'), '会话必须按工作区分组')
assert.ok(clientSource.includes('workspaceKey(s.cwd) === workspace'), '画布只画当前工作区的会话')
assert.ok(clientSource.includes('className: \'bc-group\''), '左侧列表必须有工作区分组标题')
assert.ok(clientSource.includes('byWorkspace'), '工作区分组必须有文案')

// --- Native fork lineage ---------------------------------------------------
// A real fork() copies the parent's event prefix and appends session/end-seed.
// header.parentSession is NOT written, so the projector must infer lineage.
const forkEvents = [
  { type: 'turn/start', seq: 1, time: 2000, data: { turn: 1 } },
  { type: 'user/message', seq: 2, time: 2001, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '父会话的问题' }] } },
  { type: 'assistant/message', seq: 3, time: 2002, data: { turn: 1, message: { content: [{ type: 'text', text: '父会话的回答' }] } } },
  { type: 'turn/end', seq: 4, time: 2003, data: { turn: 1, reason: 'completed' } },
]
const childEvents = [
  ...forkEvents.map((e) => ({ ...e })),
  { type: 'session/end-seed', seq: 5, time: 2003, data: { inherited: true } },
  { type: 'turn/start', seq: 6, time: 3000, data: { turn: 2 } },
  { type: 'user/message', seq: 7, time: 3001, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '子会话的问题' }] } },
  { type: 'assistant/message', seq: 8, time: 3002, data: { turn: 2, message: { content: [{ type: 'text', text: '子会话的回答' }] } } },
  { type: 'turn/end', seq: 9, time: 3003, data: { turn: 2, reason: 'completed' } },
]

let forkRoute
const forkCtx = {
  sessionQuery: {
    listSessions: async () => [
      { header: { id: 'parent', createdAt: 2000 } },
      { header: { id: 'child', createdAt: 3000, isSeeded: true } },
    ],
    readSession: async (id) => ({ events: id === 'parent' ? forkEvents : childEvents }),
    readTitleSnapshots: async () => [],
  },
  connection: { fetch: { register: (r) => { forkRoute = r } } },
}
apply(forkCtx)
const forkBody = await (await forkRoute.fetch()).json()
const forkParent = forkBody.sessions.filter((s) => s.id === 'parent')[0]
const forkChild = forkBody.sessions.filter((s) => s.id === 'child')[0]
assert.equal(forkParent.parent, null, '原生会话没有父')
assert.equal(forkChild.parent, 'parent', 'fork 子会话必须从继承前缀反推出父会话')
assert.equal(forkChild.forkSeq, 4, '切点必须是 end-seed 的上一个 seq')
assert.equal(forkChild.cards.length, 2, '子会话只保留分叉后的新卡片，继承的旧对话不重复出现')
assert.deepEqual(forkChild.cards.map((c) => c.title), ['子会话的问题', '子会话的回答'])
assert.ok(!JSON.stringify(forkChild.cards).includes('父会话'), '父会话的对话不得在子会话里重复投影')
assert.equal(forkParent.cards.length, 2, '父会话卡片不受影响')

// The client must anchor the fork edge to that exact cut, not a time guess.
const clientForFork = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
assert.ok(clientForFork.includes("n.forkAt === kid.forkSeq"), '分叉连线必须用精确切点定位卡片')
assert.ok(clientForFork.includes("typeof kid.forkSeq === 'number'"), '客户端必须读取 forkSeq')

console.log('projector: all assertions passed')
