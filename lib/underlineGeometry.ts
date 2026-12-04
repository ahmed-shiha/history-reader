export type Point = [number, number]

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

function textNodes(root: Node): { node: Text; start: number }[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const out: { node: Text; start: number }[] = []
  let offset = 0
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    out.push({ node, start: offset })
    offset += node.length
  }
  return out
}

// One box per visual line covered by the character range
function lineBoxes(root: HTMLElement, start: number, end: number): Box[] {
  const lines: Box[] = []
  const range = document.createRange()
  for (const { node, start: nodeStart } of textNodes(root)) {
    const from = Math.max(start - nodeStart, 0)
    const to = Math.min(end - nodeStart, node.length)
    if (from >= to || !node.data.slice(from, to).trim()) continue
    range.setStart(node, from)
    range.setEnd(node, to)
    for (const r of Array.from(range.getClientRects())) {
      if (r.width === 0) continue
      const mid = (r.top + r.bottom) / 2
      const line = lines.find((l) => mid > l.top && mid < l.bottom)
      if (line) {
        line.left = Math.min(line.left, r.left)
        line.right = Math.max(line.right, r.right)
        line.top = Math.min(line.top, r.top)
        line.bottom = Math.max(line.bottom, r.bottom)
      } else {
        lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
      }
    }
  }
  return lines.sort((a, b) => a.top - b.top)
}

// Find the words sitting just above a stroke (viewport coordinates)
export function matchStroke(root: HTMLElement, stroke: Point[]) {
  const xs = stroke.map((p) => p[0])
  const ys = stroke.map((p) => p[1]).sort((a, b) => a - b)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const y = ys[Math.floor(ys.length / 2)]

  const range = document.createRange()
  const words: { start: number; end: number; bottom: number; h: number; d: number }[] = []

  for (const { node, start } of textNodes(root)) {
    range.selectNodeContents(node)
    const bounds = range.getBoundingClientRect()
    if (bounds.bottom < y - 80 || bounds.top > y + 40) continue
    for (const m of Array.from(node.data.matchAll(/\S+/g))) {
      range.setStart(node, m.index!)
      range.setEnd(node, m.index! + m[0].length)
      const r = range.getBoundingClientRect()
      if (r.width === 0) continue
      const overlap = Math.min(r.right, maxX) - Math.max(r.left, minX)
      if (overlap < Math.min(r.width, maxX - minX) * 0.4) continue
      const d = y - r.bottom
      if (d < -0.45 * r.height || d > 0.8 * r.height) continue
      words.push({
        start: start + m.index!,
        end: start + m.index! + m[0].length,
        bottom: r.bottom,
        h: r.height,
        d,
      })
    }
  }
  if (words.length === 0) return null

  const best = words.reduce((a, b) => (Math.abs(b.d) < Math.abs(a.d) ? b : a))
  const onLine = words.filter((w) => Math.abs(w.bottom - best.bottom) < best.h * 0.4)
  const charStart = Math.min(...onLine.map((w) => w.start))
  const charEnd = Math.max(...onLine.map((w) => w.end))

  const line = lineBoxes(root, charStart, charEnd)[0]
  if (!line) return null
  const width = line.right - line.left
  const height = line.bottom - line.top
  const points: Point[] = stroke.map(([px, py]) => [
    Number(((px - line.left) / width).toFixed(4)),
    Number(((py - line.bottom) / height).toFixed(4)),
  ])

  return {
    text: (root.textContent ?? '').slice(charStart, charEnd),
    char_start: charStart,
    char_end: charEnd,
    points,
  }
}

// Re-project a saved stroke onto the current layout (viewport coordinates)
export function projectStroke(
  root: HTMLElement,
  saved: { text: string; char_start: number; char_end: number; points: Point[] },
): Point[][] {
  const content = root.textContent ?? ''
  let start = saved.char_start
  // If the chapter was edited, relocate the words nearest their old position
  if (content.slice(start, saved.char_end) !== saved.text) {
    const after = content.indexOf(saved.text, start)
    const before = content.lastIndexOf(saved.text, start)
    const found = [after, before].filter((i) => i >= 0)
    if (found.length === 0) return []
    start = found.reduce((a, b) => (Math.abs(b - saved.char_start) < Math.abs(a - saved.char_start) ? b : a))
  }
  const lines = lineBoxes(root, start, start + saved.text.length)
  if (lines.length === 0) return []

  if (lines.length === 1) {
    const l = lines[0]
    return [saved.points.map(([u, v]) => [l.left + u * (l.right - l.left), l.bottom + v * (l.bottom - l.top)])]
  }

  // Text now wraps: lay the stroke along the lines in right-to-left reading order
  const total = lines.reduce((sum, l) => sum + (l.right - l.left), 0)
  const segments: Point[][] = lines.map(() => [])
  for (const [u, v] of saved.points) {
    let s = Math.min(1, Math.max(0, 1 - u)) * total
    let i = 0
    while (i < lines.length - 1 && s > lines[i].right - lines[i].left) {
      s -= lines[i].right - lines[i].left
      i++
    }
    const l = lines[i]
    segments[i].push([l.right - s, l.bottom + v * (l.bottom - l.top)])
  }
  return segments.filter((seg) => seg.length > 1)
}
