/**
 * Browser half of @local/branch-canvas.
 *
 * Hand-written in the client module loader's lazy-CJS factory format, so this
 * half needs no bundler: React is the only required external module. The page
 * draws its canvas with plain DOM inside a React host and reads sessions from
 * the Host route registered by index.js.
 */
window.__ModuleLoader__.load({
  id: 'dsh-branch-canvas',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const useRef = React.useRef
    const useState = React.useState
    const useEffect = React.useEffect
    const NS = 'branchCanvas'
    const ROUTE = '/api/branch-canvas/sessions'
    const CARD_W = 300
    const CARD_H = 162
    const HEAD_W = 300
    const HEAD_H = 44
    const STEP_X = CARD_W + 34
    const ROW_H = 268

    const zh = {
      'panel': '分支画板',
      'title': '会话分支画板',
      'subtitle': '原生会话日志投影 · 点卡片开分支',
      'loading': '正在读取会话日志…',
      'retry': '重新读取',
      'search': '搜索卡片…',
      'fit': '适应视图',
      'sessions': '任务',
      'cards': '卡片',
      'turn': '第 {n} 轮',
      'ask': '问',
      'answer': '答',
      'open': '打开会话',
      'detail': '卡片详情',
      'noSelection': '点一张卡片查看完整内容',
      'empty': '还没有可投影的会话。先在 DSH 里开始一段对话。',
      'error': '读取失败',
      'hint': '拖空白平移 · 滚轮缩放 · 点卡片看全文 · 点 ⑂ 从这句开分叉',
      'fork': '从这句开分叉',
      'forkHint': '新会话继承到这条消息为止，原会话不变。',
      'forkBusy': '正在创建分支…',
      'forkFail': '分叉失败',
      'forkUnavailable': '分叉服务不可用：请确认 DSH 版本 ≥ 0.2.0',
      'forkDone': '分支已创建并打开',
      'forkAt': '切点',
      'treeCount': '当前图',
      'workspace': '工作区',
      'allWorkspaces': '全部工作区',
      'byWorkspace': '按工作区分组',
    }
    const en = {
      'panel': 'Branch Canvas',
      'title': 'Session Branch Canvas',
      'subtitle': 'Native session log projection · fork from any card',
      'loading': 'Reading session log…',
      'retry': 'Reload',
      'search': 'Search cards…',
      'fit': 'Fit view',
      'sessions': 'tasks',
      'cards': 'cards',
      'turn': 'Turn {n}',
      'ask': 'Ask',
      'answer': 'Answer',
      'open': 'Open session',
      'detail': 'Card detail',
      'noSelection': 'Select a card to read its full content',
      'empty': 'No session to project yet. Start a conversation in DSH first.',
      'error': 'Read failed',
      'hint': 'Drag to pan · wheel to zoom · click a card for full text · ⑂ forks from that message',
      'fork': 'Fork from here',
      'forkHint': 'New session inherits up to this message. The original is unchanged.',
      'forkBusy': 'Creating branch…',
      'forkFail': 'Fork failed',
      'forkUnavailable': 'Fork service unavailable: requires DSH >= 0.2.0',
      'forkDone': 'Branch created and opened',
      'forkAt': 'cut',
      'treeCount': 'in view',
      'workspace': 'Workspace',
      'allWorkspaces': 'All workspaces',
      'byWorkspace': 'Grouped by workspace',
    }

    function injectStyles() {
      if (document.getElementById('branch-canvas-styles')) return
      const style = document.createElement('style')
      style.id = 'branch-canvas-styles'
      style.textContent = [
        '.bc-app{display:flex;flex-direction:column;height:100%;min-height:0;color:inherit;font-size:13px;--bc-line:rgba(128,128,128,.26);--bc-soft:rgba(128,128,128,.10);--bc-strong:rgba(128,128,128,.20)}',
        '.bc-top{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--bc-line);flex-wrap:wrap}',
        '.bc-top strong{font-size:14px}',
        '.bc-muted{opacity:.62}',
        '.bc-top .bc-sp{flex:1}',
        '.bc-btn{border:1px solid var(--bc-line);background:var(--bc-soft);color:inherit;border-radius:6px;padding:5px 9px;cursor:pointer}',
        '.bc-btn:hover{background:var(--bc-strong)}',
        '.bc-input{border:1px solid var(--bc-line);background:var(--bc-soft);color:inherit;border-radius:6px;padding:5px 9px;outline:none;width:190px}',
        '.bc-main{flex:1;display:flex;min-height:0}',
        '.bc-tree{width:220px;flex:0 0 220px;border-right:1px solid var(--bc-line);overflow:auto;padding:8px}',
        '.bc-treehead{font-size:11px;opacity:.6;padding:4px 6px 8px;letter-spacing:.05em}',
        '.bc-row{display:flex;gap:6px;align-items:center;padding:5px 7px;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden}',
        '.bc-row:hover{background:var(--bc-soft)}',
        '.bc-row.on{background:var(--bc-strong)}',
        '.bc-row .bc-txt{overflow:hidden;text-overflow:ellipsis}',
        '.bc-row .bc-dot{width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:#4f46e5}',
        '.bc-group{padding:8px 6px 3px;font-size:11px;opacity:.62;letter-spacing:.03em;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.bc-group:hover{opacity:1}',
        '.bc-group.on{opacity:1;color:#4f46e5;font-weight:600}',
        '.bc-stage{flex:1;position:relative;min-width:0;overflow:hidden}',
        '.bc-viewport{position:absolute;inset:0;overflow:hidden;cursor:grab;background-image:radial-gradient(circle,var(--bc-line) 1px,transparent 1px);background-size:22px 22px}',
        '.bc-viewport.grab{cursor:grabbing}',
        '.bc-world{position:absolute;left:0;top:0;transform-origin:0 0}',
        '.bc-edges{position:absolute;overflow:visible;pointer-events:none}',
        '.bc-edge{fill:none;stroke:currentColor;stroke-width:1.6;opacity:.42}',
        '.bc-edge.on{opacity:1;stroke-width:2.4}',
        '.bc-cards{position:absolute;left:0;top:0}',
        '.bc-card{position:absolute;width:300px;height:162px;border:1px solid var(--bc-line);border-radius:10px;background:var(--bc-soft);overflow:hidden;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.10);display:flex;flex-direction:column}',
        '.bc-card:hover{border-color:currentColor}',
        '.bc-card.on{border-color:#4f46e5;box-shadow:0 0 0 2px rgba(79,70,229,.22)}',
        '.bc-card.hit{outline:2px solid #eab308}',
        '.bc-card .bc-bar{height:3px}',
        '.bc-card .bc-head{display:flex;align-items:center;gap:6px;padding:9px 11px 5px}',
        '.bc-card .bc-role{font-size:11px;font-weight:700;color:#fff;border-radius:4px;padding:2px 7px}',
        '.bc-card .bc-time{font-size:11px;opacity:.6;margin-left:auto}',
        '.bc-card .bc-title{padding:4px 11px 0;font-size:13px;line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;word-break:break-word}',
        '.bc-card .bc-forkline{margin:auto 11px 0;font-size:10px;opacity:.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.bc-fork{position:absolute;right:9px;bottom:8px;z-index:2;border:1px solid var(--bc-line);background:var(--bc-soft);color:inherit;border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer}',
        '.bc-fork:hover{border-color:#4f46e5;color:#4f46e5}',
        '.bc-fork:disabled{opacity:.45;cursor:default}',
        '.bc-fork.busy{opacity:.7}',
        '.bc-notice{margin-top:10px;font-size:11px;line-height:1.5;color:#dc2626;word-break:break-word}',
        '.bc-header{position:absolute;width:300px;height:44px;border:1px solid var(--bc-line);border-radius:10px;background:var(--bc-strong);display:flex;align-items:center;gap:8px;padding:0 11px;cursor:pointer}',
        '.bc-row .bc-depth{font-size:10px;opacity:.5;flex:0 0 auto}',
        '.bc-header .bc-dot{width:9px;height:9px;border-radius:50%;flex:0 0 9px;background:#4f46e5}',
        '.bc-header .bc-name{font-weight:600;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.bc-header .bc-open{font-size:10px;opacity:.6;margin-left:auto;white-space:nowrap}',
        '.bc-zoom{position:absolute;left:12px;bottom:12px;display:flex;gap:4px;align-items:center;border:1px solid var(--bc-line);background:var(--bc-soft);border-radius:8px;padding:3px}',
        '.bc-zoom button{border:0;background:transparent;color:inherit;width:25px;height:25px;border-radius:5px;cursor:pointer}',
        '.bc-zoom button:hover{background:var(--bc-strong)}',
        '.bc-zoom span{min-width:44px;text-align:center;font-size:11px;opacity:.7}',
        '.bc-detail{width:280px;flex:0 0 280px;border-left:1px solid var(--bc-line);overflow:auto;padding:14px}',
        '.bc-detail h4{margin:0 0 10px;font-size:12px;opacity:.7;font-weight:600}',
        '.bc-detail .bc-full{white-space:pre-wrap;line-height:1.65;font-size:12px}',
        '.bc-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;opacity:.6;pointer-events:none}',
        '.bc-toast{position:absolute;right:14px;top:12px;background:var(--bc-strong);border-radius:6px;padding:6px 10px;font-size:11px}',
      ].join('\n')
      document.head.appendChild(style)
    }

    function stamp(ms) {
      try {
        const d = new Date(ms)
        return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
      } catch (_e) {
        return ''
      }
    }

    // Sessions carry their DSH workspace path (cwd). Group by the full path
    // so two folders with the same last segment never merge; show only the
    // last segment in the UI, with the full path as a tooltip.
    function workspaceKey(cwd) {
      return typeof cwd === 'string' && cwd ? cwd : '(无工作区)'
    }

    function workspaceLabel(key) {
      if (key === '(无工作区)') return '默认工作区'
      const parts = String(key).split(/[\\/]+/).filter(Boolean)
      return parts[parts.length - 1] || key
    }

    function groupByWorkspace(sessions) {
      const groups = []
      const byKey = {}
      sessions.forEach((session) => {
        const key = workspaceKey(session.cwd)
        if (!byKey[key]) {
          byKey[key] = { key, label: workspaceLabel(key), sessions: [] }
          groups.push(byKey[key])
        }
        byKey[key].sessions.push(session)
      })
      groups.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
      return groups
    }

    // One task at a time: build the parent/child index over all sessions,
    // then draw only the active task and its forks.
    function treeIndex(sessions) {
      const byId = {}
      const children = {}
      sessions.forEach((session) => { byId[session.id] = session })
      sessions.forEach((session) => {
        if (session.parent && byId[session.parent]) {
          (children[session.parent] || (children[session.parent] = [])).push(session)
        }
      })
      function depthOf(id) {
        let depth = 0
        let current = byId[id]
        while (current && current.parent && byId[current.parent] && depth < 20) {
          current = byId[current.parent]
          depth++
        }
        return depth
      }
      return { byId, children, depthOf }
    }

    function hcurve(x1, y1, x2, y2) {
      const mid = (x1 + x2) / 2
      return 'M' + x1 + ' ' + y1 + ' C' + mid + ' ' + y1 + ' ' + mid + ' ' + y2 + ' ' + x2 + ' ' + y2
    }

    // Gentle downward sag: leaves the source straight down, bows slightly,
    // then settles into the child header. Keeps the vertical feel without
    // looking like a rigid ruler.
    function vcurve(x1, y1, x2, y2) {
      const dy = Math.max(1, y2 - y1)
      const bend = Math.min(24, Math.max(8, dy / 5))
      return 'M' + x1 + ' ' + y1 +
        ' C' + (x1 + bend) + ' ' + (y1 + dy * 0.4) +
        ' ' + (x2 + bend) + ' ' + (y2 - dy * 0.4) +
        ' ' + x2 + ' ' + y2
    }

    function CanvasPage(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const openSession = typeof props.openSession === 'function' ? props.openSession : () => {}
      const hostRef = useRef(null)
      const viewportRef = useRef(null)
      const worldRef = useRef(null)
      const cardsRef = useRef(null)
      const edgesRef = useRef(null)
      const viewRef = useRef({ scale: 1, x: 40, y: 30 })
      const dragRef = useRef(null)
      const nodesRef = useRef([])
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [selected, setSelected] = useState(null)
      const [term, setTerm] = useState('')
      const [revision, setRevision] = useState(0)
      const [busyId, setBusyId] = useState('')
      const [notice, setNotice] = useState('')
      const [activeId, setActiveId] = useState('')
      const [workspace, setWorkspace] = useState('')
      const sessionsSvc = props.sessionsSvc

      function forkFrom(node) {
        if (!node || !sessionsSvc || typeof sessionsSvc.fork !== 'function') {
          setNotice(t('forkUnavailable'))
          return
        }
        setBusyId(node.id)
        setNotice('')
        try {
          Promise.resolve(sessionsSvc.fork({
            sessionId: node.sessionId,
            atSeq: node.forkAt,
            increaseTitle: true,
            onCreated: (childId) => openSession(childId),
          })).then(() => {
            setBusyId('')
            setNotice(t('forkDone'))
            load()
          }).catch((err) => {
            setBusyId('')
            setNotice(t('forkFail') + ': ' + String((err && err.message) || err))
          })
        } catch (err) {
          setBusyId('')
          setNotice(t('forkFail') + ': ' + String((err && err.message) || err))
        }
      }

      function load() {
        setLoading(true)
        setError('')
        fetch(ROUTE, { method: 'GET' })
          .then(async (res) => {
            if (!res.ok) {
              let detail = ''
              try { detail = (await res.text()).slice(0, 400) } catch (_error) { /* empty body */ }
              throw new Error('HTTP ' + res.status + (detail ? ': ' + detail : ''))
            }
            return res.json()
          })
          .then((json) => {
            setData(json)
            const list = (json && json.sessions) || []
            const idx = treeIndex(list)
            const candidatesRoot = workspace
              ? list.filter((s) => workspaceKey(s.cwd) === workspace)
              : list
            const roots = candidatesRoot.filter((s) => !s.parent || !idx.byId[s.parent])
            setActiveId((prev) => {
              if (prev && candidatesRoot.some((s) => s.id === prev)) return prev
              return roots[0] ? roots[0].id : (candidatesRoot[0] ? candidatesRoot[0].id : '')
            })
            setSelected(null)
            setLoading(false)
          })
          .catch((err) => { setError(String(err && err.message || err)); setLoading(false) })
      }

      useEffect(() => { load() }, [])

      function layout(sessions, rootId) {
        const index = treeIndex(sessions)
        const root = (rootId && index.byId[rootId]) || sessions[0]
        if (!root) return []
        const nodes = []
        const seen = {}
        let row = 0

        function walk(session, depth, forkX) {
          if (seen[session.id]) return
          seen[session.id] = true
          // Align a forked session under the card that spawned it, so the
          // fork edge can be a single straight vertical line.
          const indent = depth === 0 ? 0 : (typeof forkX === 'number'
            ? forkX + CARD_W / 2 - HEAD_W / 2
            : depth * 36)
          const headerY = row * ROW_H
          nodes.push({
            id: 'header:' + session.id,
            kind: 'header',
            sessionId: session.id,
            x: indent,
            y: headerY,
            title: session.title,
            parent: session.parent,
            depth: depth,
            forkX: forkX,
          })
          const cardY = headerY + HEAD_H + 16
          session.cards.forEach((card, cardIndex) => {
            nodes.push({
              id: card.id,
              kind: 'card',
              sessionId: session.id,
              x: indent + cardIndex * STEP_X,
              y: cardY,
              role: card.role,
              title: card.title,
              content: card.content,
              time: card.time,
              turn: card.turn,
              forkAt: card.forkAt,
              depth: depth,
            })
          })
          row++

          // Forks drop from the exact inherited cut, falling back to time guess.
          const kids = (index.children[session.id] || []).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
          kids.forEach((kid) => {
            let anchor = null
            if (typeof kid.forkSeq === 'number') {
              anchor = nodes.filter((n) => n.sessionId === session.id && n.kind === 'card' && n.forkAt === kid.forkSeq)[0]
            }
            if (!anchor) {
              let guess = session.cards[0]
              for (const card of session.cards) {
                if (card.time <= (kid.createdAt || Infinity)) guess = card
              }
              anchor = guess && nodes.filter((n) => n.id === guess.id)[0]
            }
            walk(kid, depth + 1, anchor ? anchor.x : indent)
          })
        }

        walk(root, 0, 0)
        return nodes
      }

      function paint() {
        const viewport = viewportRef.current
        const world = worldRef.current
        const cards = cardsRef.current
        const edges = edgesRef.current
        if (!viewport || !world || !cards || !edges || !data) return
        const scoped = workspace
          ? (data.sessions || []).filter((s) => workspaceKey(s.cwd) === workspace)
          : (data.sessions || [])
        const nodes = layout(scoped, activeId)
        nodesRef.current = nodes
        const byId = {}
        nodes.forEach((node) => { byId[node.id] = node })

        const minX = nodes.length ? Math.min.apply(null, nodes.map((n) => n.x)) - 80 : 0
        const minY = nodes.length ? Math.min.apply(null, nodes.map((n) => n.y)) - 80 : 0
        const maxX = nodes.length ? Math.max.apply(null, nodes.map((n) => n.x + CARD_W)) + 80 : 600
        const maxY = nodes.length ? Math.max.apply(null, nodes.map((n) => n.y + (n.kind === 'header' ? HEAD_H : CARD_H))) + 80 : 400
        edges.style.left = minX + 'px'
        edges.style.top = minY + 'px'
        edges.setAttribute('width', maxX - minX)
        edges.setAttribute('height', maxY - minY)
        edges.setAttribute('viewBox', minX + ' ' + minY + ' ' + (maxX - minX) + ' ' + (maxY - minY))

        const query = term.trim().toLowerCase()
        cards.innerHTML = nodes.map((node) => {
          if (node.kind === 'header') {
            return '<div class="bc-header" data-id="' + node.id + '" style="left:' + node.x + 'px;top:' + node.y + 'px">' +
              '<span class="bc-dot"></span><span class="bc-name">' + escapeHtml(node.title || '') + '</span>' +
              '<span class="bc-open">' + t('open') + '</span></div>'
          }
          const color = node.role === 'user' ? '#3b82f6' : '#10b981'
          const hit = query && (node.title + ' ' + node.content).toLowerCase().indexOf(query) >= 0
          return '<div class="bc-card' + (selected && selected.id === node.id ? ' on' : '') + (hit ? ' hit' : '') + '" data-id="' + node.id + '" style="left:' + node.x + 'px;top:' + node.y + 'px">' +
            '<div class="bc-bar" style="background:' + color + '"></div>' +
            '<div class="bc-head"><span class="bc-role" style="background:' + color + '">' + t(node.role === 'user' ? 'ask' : 'answer') + '</span>' +
            '<span class="bc-time">' + t('turn', { n: node.turn || 0 }) + ' · ' + stamp(node.time) + '</span></div>' +
            '<div class="bc-title">' + escapeHtml(node.title || '') + '</div>' +
            '<div class="bc-forkline">seq ' + node.id.split(':').pop() + ' · ' + t('forkAt') + ' ' + (node.forkAt == null ? '—' : node.forkAt) + '</div>' +
            '<button class="bc-fork' + (busyId === node.id ? ' busy' : '') + '" data-fork="1" title="' + escapeHtml(t('fork')) + '"' + (busyId ? ' disabled' : '') + '>⑂ ' + escapeHtml(t('fork')) + '</button></div>'
        }).join('')

        const lines = []
        const cardsBySession = {}
        nodes.forEach((node) => {
          if (node.kind !== 'card') return
          ;(cardsBySession[node.sessionId] || (cardsBySession[node.sessionId] = [])).push(node)
        })
        // Horizontal trunk: cards run left to right inside one task.
        Object.keys(cardsBySession).forEach((id) => {
          const list = cardsBySession[id]
          for (let i = 1; i < list.length; i++) {
            const a = list[i - 1]
            const b = list[i]
            lines.push(hcurve(a.x + CARD_W, a.y + CARD_H / 2, b.x, b.y + CARD_H / 2))
          }
        })
        // Downward fork: from the source card to the child session header.
        nodes.forEach((node) => {
          if (node.kind !== 'header' || node.forkX == null) return
          const parentCards = cardsBySession[node.parent] || []
          const source = parentCards.filter((c) => c.x === node.forkX)[0] || parentCards[0]
            const x1 = source ? source.x + CARD_W / 2 : node.forkX + CARD_W / 2
            const y1 = source ? source.y + CARD_H : node.y
            lines.push(vcurve(x1, y1, node.x + HEAD_W / 2, node.y))
        })
        edges.innerHTML = lines.map((d) => '<path class="bc-edge" d="' + d + '"/>').join('')
        applyView()
      }

      function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
      }

      function applyView() {
        if (!worldRef.current) return
        const view = viewRef.current
        worldRef.current.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.scale + ')'
        const label = hostRef.current && hostRef.current.querySelector('[data-bc-pct]')
        if (label) label.textContent = Math.round(view.scale * 100) + '%'
      }

      function bounds() {
        const nodes = nodesRef.current
        if (!nodes.length) return null
        return {
          minX: Math.min.apply(null, nodes.map((n) => n.x)),
          minY: Math.min.apply(null, nodes.map((n) => n.y)),
          maxX: Math.max.apply(null, nodes.map((n) => n.x + CARD_W)),
          maxY: Math.max.apply(null, nodes.map((n) => n.y + (n.kind === 'header' ? HEAD_H : CARD_H))),
        }
      }

      function centerAt(scale) {
        const viewport = viewportRef.current
        const box = bounds()
        if (!box || !viewport) return
        const view = viewRef.current
        view.scale = scale
        view.x = (viewport.clientWidth - (box.maxX - box.minX) * scale) / 2 - box.minX * scale
        view.y = (viewport.clientHeight - (box.maxY - box.minY) * scale) / 2 - box.minY * scale
        applyView()
      }

      function fit() {
        const viewport = viewportRef.current
        const box = bounds()
        if (!box || !viewport) return
        const scale = Math.max(0.12, Math.min((viewport.clientWidth - 90) / (box.maxX - box.minX), (viewport.clientHeight - 90) / (box.maxY - box.minY), 1.25))
        centerAt(scale)
      }

      // Initial zoom is a fixed 50% so cards stay readable; ⌖ still fits to viewport.
      function initialView() { centerAt(0.5) }

      useEffect(() => { paint() }, [data, revision, term, selected, busyId, activeId, workspace])
      useEffect(() => { const id = setTimeout(initialView, 40); return () => clearTimeout(id) }, [data, activeId, workspace])

      useEffect(() => {
        const viewport = viewportRef.current
        const cards = cardsRef.current
        if (!viewport || !cards) return undefined

        function onDown(event) {
          if (event.button !== 0) return
          if (event.target.closest('.bc-card') || event.target.closest('.bc-header')) return
          const view = viewRef.current
          dragRef.current = { kind: 'pan', sx: event.clientX, sy: event.clientY, ox: view.x, oy: view.y }
          viewport.classList.add('grab')
        }
        function onClick(event) {
          const cell = event.target.closest('[data-id]')
          if (!cell) return
          const id = cell.getAttribute('data-id')
          const node = nodesRef.current.filter((item) => item.id === id)[0]
          if (!node) return
          if (node.kind === 'header') { openSession(node.sessionId); return }
          if (event.target.closest('[data-fork]')) { forkFrom(node); return }
          setSelected(node)
        }
        function onWheel(event) {
          event.preventDefault()
          const rect = viewport.getBoundingClientRect()
          const cx = event.clientX - rect.left
          const cy = event.clientY - rect.top
          const view = viewRef.current
          const wx = (cx - view.x) / view.scale
          const wy = (cy - view.y) / view.scale
          view.scale = Math.max(0.12, Math.min(2.5, view.scale * (event.deltaY > 0 ? 0.9 : 1.1)))
          view.x = cx - wx * view.scale
          view.y = cy - wy * view.scale
          applyView()
        }
        function onMove(event) {
          const drag = dragRef.current
          if (!drag || drag.kind !== 'pan') return
          const view = viewRef.current
          view.x = drag.ox + event.clientX - drag.sx
          view.y = drag.oy + event.clientY - drag.sy
          applyView()
        }
        function onUp() {
          dragRef.current = null
          viewport.classList.remove('grab')
        }
        viewport.addEventListener('mousedown', onDown)
        viewport.addEventListener('wheel', onWheel, { passive: false })
        viewport.addEventListener('click', onClick)
        document.addEventListener('mousemove', onMove)
        document.addEventListener('mouseup', onUp)
        return () => {
          viewport.removeEventListener('mousedown', onDown)
          viewport.removeEventListener('wheel', onWheel)
          viewport.removeEventListener('click', onClick)
          document.removeEventListener('mousemove', onMove)
          document.removeEventListener('mouseup', onUp)
        }
      }, [data])

      const sessions = (data && data.sessions) || []
      const groups = groupByWorkspace(sessions)
      const scoped = workspace ? sessions.filter((session) => workspaceKey(session.cwd) === workspace) : sessions
      const tree = treeIndex(scoped)
      const cardCount = scoped.reduce((sum, session) => sum + session.cards.length, 0)
      const activeTreeCount = (function countTree(id) {
        let total = 1
        ;(tree.children[id] || []).forEach((kid) => { total += countTree(kid.id) })
        return total
      })(activeId || (scoped[0] && scoped[0].id) || '')

      return h('div', { className: 'bc-app', ref: hostRef },
        h('div', { className: 'bc-top' },
          h('strong', null, t('title')),
          h('span', { className: 'bc-muted' }, t('subtitle')),
          h('span', { className: 'bc-sp' }),
          h('input', {
            className: 'bc-input',
            type: 'text',
            placeholder: t('search'),
            value: term,
            onChange: (event) => setTerm(event.target.value),
          }),
          h('button', { className: 'bc-btn', onClick: () => setRevision(revision + 1) }, t('retry')),
          h('button', { className: 'bc-btn', onClick: fit }, t('fit'))
        ),
        h('div', { className: 'bc-main' },
          h('aside', { className: 'bc-tree' },
            h('div', { className: 'bc-treehead' }, t('byWorkspace') + ' · ' + scoped.length + ' / ' + t('cards') + ' ' + cardCount + ' · ' + t('treeCount') + ' ' + activeTreeCount),
            h('div', {
              key: '__all__',
              className: 'bc-group' + (workspace ? '' : ' on'),
              title: t('allWorkspaces'),
              onClick: () => {
                setWorkspace('')
                setActiveId('')
                setSelected(null)
              },
            }, '◉ ' + t('allWorkspaces') + ' (' + sessions.length + ')'),
            groups.map((group) => {
              const isCurrent = workspace === group.key
              const visible = !workspace || isCurrent
              return h('div', { key: group.key },
                h('div', {
                  className: 'bc-group' + (isCurrent ? ' on' : ''),
                  title: group.key || t('workspace'),
                  onClick: () => {
                    setWorkspace(isCurrent ? '' : group.key)
                    setActiveId('')
                    setSelected(null)
                  },
                }, (isCurrent ? '▾ ' : '▸ ') + group.label + ' (' + group.sessions.length + ')'),
                visible ? group.sessions.map((session) => {
                  const depth = tree.depthOf(session.id)
                  const isActive = session.id === (activeId || (scoped[0] && scoped[0].id))
                  return h('div', {
                    key: session.id,
                    className: 'bc-row' + (isActive ? ' on' : ''),
                    title: session.title,
                    onClick: () => {
                      setActiveId(session.id)
                      setSelected(null)
                      setNotice('')
                    },
                  },
                    h('span', { className: 'bc-depth' }, depth ? '↳'.repeat(Math.min(depth, 3)) : '•'),
                    h('span', { className: 'bc-dot' }),
                    h('span', { className: 'bc-txt' }, session.title)
                  )
                }) : null
              )
            })
          ),
          h('section', { className: 'bc-stage' },
            h('div', { className: 'bc-viewport', ref: viewportRef },
              h('div', { className: 'bc-world', ref: worldRef },
                h('svg', { className: 'bc-edges', ref: edgesRef, xmlns: 'http://www.w3.org/2000/svg' }),
                h('div', { className: 'bc-cards', ref: cardsRef })
              )
            ),
            loading ? h('div', { className: 'bc-empty' }, t('loading')) : null,
            !loading && !sessions.length ? h('div', { className: 'bc-empty' }, error ? t('error') + ': ' + error : t('empty')) : null,
            h('div', { className: 'bc-zoom' },
              h('button', { onClick: () => { viewRef.current.scale = Math.max(0.12, viewRef.current.scale / 1.2); applyView() } }, '−'),
              h('span', { 'data-bc-pct': '' }, '100%'),
              h('button', { onClick: () => { viewRef.current.scale = Math.min(2.5, viewRef.current.scale * 1.2); applyView() } }, '+'),
              h('button', { onClick: fit }, '⌖')
            )
          ),
          h('aside', { className: 'bc-detail' },
            h('h4', null, t('detail')),
            selected
              ? h('div', null,
                  h('div', { className: 'bc-muted' }, t('turn', { n: selected.turn || 0 }) + ' · ' + stamp(selected.time)),
                  h('div', { className: 'bc-full' }, selected.content || ''),
                  h('button', {
                    className: 'bc-btn',
                    style: { marginTop: 12, width: '100%' },
                    disabled: !!busyId,
                    onClick: () => forkFrom(selected),
                  }, busyId === selected.id ? t('forkBusy') : '⑂ ' + t('fork')),
                  h('div', { className: 'bc-muted', style: { marginTop: 6, fontSize: 11 } }, t('forkHint'))
                )
              : h('div', { className: 'bc-muted' }, t('noSelection')),
            notice ? h('div', { className: 'bc-notice' }, notice) : null,
            h('div', { className: 'bc-muted', style: { marginTop: 18, lineHeight: 1.6 } }, t('hint'))
          )
        )
      )
    }

    injectStyles()

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'branch-canvas: dictionaries')
        let t = (key) => key
        try { t = ctx.locale.bind(NS) } catch (_error) { /* locale service optional */ }

        let workspace
        try { workspace = ctx.get ? ctx.get('uiWorkspace') : undefined } catch (_error) { workspace = undefined }
        const openSession = (id) => {
          if (workspace && typeof workspace.openSession === 'function') workspace.openSession(id)
        }
        let sessionsSvc
        try { sessionsSvc = (ctx.get && ctx.get('sessions')) || ctx.sessions || undefined } catch (_error) { sessionsSvc = undefined }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'branch-canvas',
          locale: NS,
          inject: () => ({ t, openSession, sessionsSvc }),
        }, CanvasPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'branch-canvas',
          order: 10,
          locale: NS,
          label: () => t('panel'),
        }, () => h('span', { 'data-branch-canvas-icon': '' }, '⌥')))
      },
    }
  },
})
