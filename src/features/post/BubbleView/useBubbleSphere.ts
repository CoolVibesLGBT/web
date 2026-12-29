import { useLayoutEffect, useRef, useState } from 'react'
import { quat, vec3 } from 'gl-matrix'

const forward = vec3.fromValues(0, 0, 1)
const goldenAngle = Math.PI * (3 - Math.sqrt(5))

// One point per profile. Leave the first at the front, with no duplicate at the opposite pole.
function point(index: number, count: number) {
  const z = 1 - 2 * index / count
  const radius = Math.sqrt(1 - z * z)
  return vec3.fromValues(radius * Math.cos(goldenAngle * index), radius * Math.sin(goldenAngle * index), z)
}

export function useBubbleSphere(users: readonly unknown[]) {
  const container = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [moving, setMoving] = useState(false)

  useLayoutEffect(() => {
    const root = container.current
    const count = users.length
    if (!root || !count) return
    const nodes = Array.from(root.querySelectorAll('button'))
    const positions = nodes.map((_, index) => point(index, count))
    const orientation = quat.create()
    const rotation = quat.create()
    const projected = vec3.create()
    let diameter = 0
    let frame = requestAnimationFrame(() => setMoving(false))
    let closest = 0
    let drag: { id: number; x: number; y: number } | null = null
    let dragged = false

    // Project the centers only. Native circular images keep their proportions at every depth.
    function render() {
      const size = Math.min(160, diameter * Math.min(.38, 1.38 / Math.sqrt(count)))
      const radius = Math.max(0, (diameter - Math.max(44, size * .8)) / 2)
      let front = -Infinity
      nodes.forEach((node, index) => {
        const [x, y, z] = vec3.transformQuat(projected, positions[index], orientation)
        const width = Math.max(44, Math.round(size * (.75 + .25 * z)))
        node.style.width = node.style.height = width + 'px'
        node.style.transform = `translate3d(${x * radius - width / 2}px, ${y * radius - width / 2}px, 0)`
        node.style.opacity = String(Math.min(1, .68 + .48 * z))
        node.style.zIndex = String(Math.round(1000 * (1 + z)))
        if (z > front) { closest = index; front = z }
      })
      setActive(closest)
    }

    function center(index: number, animate: boolean) {
      cancelAnimationFrame(frame)
      vec3.transformQuat(projected, positions[index], orientation)
      quat.rotationTo(rotation, projected, forward)
      const start = quat.clone(orientation)
      const end = quat.multiply(quat.create(), rotation, start)
      const time = performance.now()
      function step(now: number) {
        const t = animate ? Math.min(1, Math.max(0, (now - time) / 200)) : 1
        quat.slerp(orientation, start, end, 1 - (1 - t) ** 3)
        render()
        if (t < 1) frame = requestAnimationFrame(step)
        else setMoving(false)
      }
      step(time)
    }

    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return
      cancelAnimationFrame(frame)
      dragged = false
      setMoving(false)
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
      // Capture on the button itself to preserve an ordinary click.
      if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId)
    }
    function move(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId || count < 2) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      const distance = Math.hypot(dx, dy)
      if (!distance || (!dragged && distance < 7)) return
      if (!dragged) setMoving(true)
      dragged = true
      drag.x = event.clientX
      drag.y = event.clientY
      quat.setAxisAngle(rotation, [-dy / distance, dx / distance, 0], distance * Math.PI / Math.max(1, diameter))
      quat.multiply(orientation, rotation, orientation)
      quat.normalize(orientation, orientation)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(render)
    }
    function up(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId) return
      drag = null
      if (!dragged) return
      render()
      center(closest, !matchMedia('(prefers-reduced-motion: reduce)').matches)
    }
    function click(event: MouseEvent) {
      if (dragged && event.detail > 0) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    function focus(event: FocusEvent) {
      if (drag || !(event.target instanceof HTMLButtonElement)) return
      const index = nodes.indexOf(event.target)
      if (index >= 0) center(index, false)
    }
    const observer = new ResizeObserver(([entry]) => {
      diameter = Math.min(entry.contentRect.width, entry.contentRect.height)
      render()
    })
    observer.observe(root)
    root.addEventListener('pointerdown', down)
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerup', up)
    root.addEventListener('pointercancel', up)
    root.addEventListener('click', click, true)
    root.addEventListener('focusin', focus)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerup', up)
      root.removeEventListener('pointercancel', up)
      root.removeEventListener('click', click, true)
      root.removeEventListener('focusin', focus)
    }
  }, [users])

  return { container, active, moving }
}
