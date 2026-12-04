/**
 * Pure layout checks for the browser canvas.
 *
 * client.js is a browser module (window.__ModuleLoader__), so the two pure
 * functions are extracted by source slice and evaluated with the real
 * constants. No DOM or DSH instance is needed.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const treeSource = source.slice(source.indexOf('function treeIndex(sessions)'), source.indexOf('function hcurve('))
const layoutSource = source.slice(source.indexOf('function layout(sessions, rootId)'), source.indexOf('function paint()'))
assert.ok(treeSource.includes('function treeIndex'), 'treeIndex 必须存在')
assert.ok(layoutSource.includes('function layout'), 'layout 必须存在')

const CARD_W = 300
const CARD_H = 162
const HEAD_W = 300
const HEAD_H = 44
const STEP_X = CARD_W + 34
const ROW_H = 268
const { layout } = new Function(
  'CARD_W', 'CARD_H', 'HEAD_W', 'HEAD_H', 'STEP_X', 'ROW_H',
  treeSource + '\n' + layoutSource + '\nreturn { layout }',
)(CARD_W, CARD_H, HEAD_W, HEAD_H, STEP_X, ROW_H)

const sessions = [
  {
    id: 'root', title: 'Root task', parent: null, createdAt: 1000,
    cards: [
      { id: 'root:2', time: 1002, role: 'user' },
      { id: 'root:4', time: 1004, role: 'assistant' },
      { id: 'root:6', time: 1006, role: 'user' },
    ],
  },
  {
    id: 'kid1', title: 'Fork one', parent: 'root', createdAt: 1005,
    cards: [{ id: 'kid1:2', time: 1008, role: 'user' }],
  },
  {
    id: 'kid2', title: 'Fork two', parent: 'kid1', createdAt: 1010,
    cards: [{ id: 'kid2:2', time: 1012, role: 'user' }],
  },
  {
    id: 'other', title: 'Other task', parent: null, createdAt: 2000,
    cards: [{ id: 'other:2', time: 2002, role: 'user' }],
  },
]

const nodes = layout(sessions, 'root')
const headers = nodes.filter((node) => node.kind === 'header')
assert.deepEqual(headers.map((node) => node.sessionId), ['root', 'kid1', 'kid2'], '只画当前任务及其分叉')
assert.deepEqual(headers.map((node) => node.y), [0, ROW_H, ROW_H * 2], '分叉逐行向下')
assert.equal(headers[0].forkX, 0, '根任务无分叉来源')

const rootCards = nodes.filter((node) => node.kind === 'card' && node.sessionId === 'root')
assert.deepEqual(rootCards.map((node) => node.x), [0, STEP_X, STEP_X * 2], '主干卡片横向排列')
assert.ok(rootCards.every((card) => card.y === rootCards[0].y), '同一任务的卡片在同一行')
assert.equal(headers[1].forkX, STEP_X, '分叉从第二个卡片下方引出')
assert.equal(headers[2].depth, 2, '深层分叉保留层级')

const other = layout(sessions, 'other')
assert.deepEqual(other.filter((node) => node.kind === 'header').map((node) => node.sessionId), ['other'], '切换任务后旧任务消失')

console.log('layout: 13 assertions passed')
