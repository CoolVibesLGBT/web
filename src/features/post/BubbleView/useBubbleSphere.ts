import { useLayoutEffect, useRef, useState } from 'react'
import { quat, vec3 } from 'gl-matrix'
import type { NearbyPerson } from '@/features/discovery/nearbyData'

const forward = vec3.fromValues(0, 0, 1)
const goldenAngle = Math.PI * (3 - Math.sqrt(5))
const restingDistance = 3
const sphereRadius = 2
const frameDuration = 1000 / 60

function point(index: number, count: number) {
  const z = 1 - 2 * index / count
  const radius = Math.sqrt(1 - z * z)
  return vec3.fromValues(radius * Math.cos(goldenAngle * index), radius * Math.sin(goldenAngle * index), z)
}

export function useBubbleSphere(users: readonly NearbyPerson[], reducedMotion: boolean) {
  const container = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [moving, setMoving] = useState(false)
  // Updating a reaction must not recreate the camera or change the selection.
  const layout = users.map(user => user.public_id).join(',')

  useLayoutEffect(() => {
    const root = container.current
    if (!root || !layout) return
    const nodes = Array.from(root.querySelectorAll('button'))
    const positions = nodes.map((_, i) => point(i, nodes.length))
    const orientation = quat.create()
    const rotation = quat.create()
    const projected = vec3.create()
    const axis = vec3.create()
    let viewport = 1
    let focalLength = 0
    let camera = restingDistance
    let speed = 0
    let frame = 0
    let lastFrame = 0
    let closest = 0
    let drag: { id: number; x: number; y: number; time: number } | null = null
    let dragged = false

    // The original sphere camera projects the centers, while the image discs
    // always face the camera. Native images also work without texture CORS.
    function render() {
      let front = -Infinity
      nodes.forEach((node, index) => {
        const [x, y, z] = vec3.transformQuat(projected, positions[index], orientation)
        const scale = .25 * (.4 + .6 * Math.abs(z))
        const radius = sphereRadius * (1 - scale)
        const projection = focalLength / (camera - radius * z)
        const width = Math.max(44, Math.round(2 * scale * projection))
        const depth = Math.min(1, Math.max(0, 2 * z - 1))
        const fade = depth * depth * (3 - 2 * depth)
        node.style.width = node.style.height = width + 'px'
        node.style.transform = `translate3d(${x * radius * projection - width / 2}px, ${y * radius * projection - width / 2}px, 0)`
        node.style.opacity = `calc(${fade} + var(--bubble-min-alpha) * ${1 - fade})`
        node.style.zIndex = String(Math.round(1000 * (1 + z)))
        if (z > front) { closest = index; front = z }
      })
    }

    function rotate(angle: number) {
      quat.setAxisAngle(rotation, axis, angle)
      quat.multiply(orientation, rotation, orientation)
      quat.normalize(orientation, orientation)
    }

    function center(index: number, fraction = 1) {
      vec3.transformQuat(projected, positions[index], orientation)
      quat.rotationTo(rotation, projected, forward)
      quat.multiply(rotation, rotation, orientation)
      quat.slerp(orientation, orientation, rotation, fraction)
      quat.normalize(orientation, orientation)
    }

    function animate(now: number) {
      const dt = Math.min(2, Math.max(.1, (now - lastFrame) / frameDuration))
      lastFrame = now
      const held = drag
      const target = held ? restingDistance + 2.5 + speed * 80 / (2 * Math.PI) : restingDistance
      camera += (target - camera) * (1 - Math.exp(-dt / (held ? 7 : 15)))
      if (held) {
        if (now - held.time > 50) speed = 0
      } else {
        speed *= Math.pow(.9, dt)
        if (speed > .001) rotate(speed * dt)
        else center(closest, 1 - Math.pow(.8, dt))
      }
      render()
      if (held || speed > .001 || camera - restingDistance > .01) {
        frame = requestAnimationFrame(animate)
      } else {
        camera = restingDistance
        center(closest)
        render()
        setActive(closest)
        setMoving(false)
      }
    }

    function down(event: PointerEvent) {
      if (!event.isPrimary || event.button !== 0) return
      cancelAnimationFrame(frame)
      dragged = false
      speed = 0
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() }
      // Capture on the button itself to preserve an ordinary click.
      if (event.target instanceof Element) event.target.setPointerCapture(event.pointerId)
    }

    function move(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId || nodes.length < 2) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      const distance = Math.hypot(dx, dy)
      if (!distance || (!dragged && distance < 7)) return
      const now = performance.now()
      if (!dragged) {
        setMoving(true)
        dragged = true
        lastFrame = now
        frame = requestAnimationFrame(animate)
      }
      const angle = distance * 5 / viewport
      vec3.set(axis, -dy / distance, dx / distance, 0)
      rotate(angle)
      speed = reducedMotion ? 0 : Math.min(.16, angle * frameDuration / Math.max(8, now - drag.time))
      drag.x = event.clientX
      drag.y = event.clientY
      drag.time = now
    }

    function up(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId) return
      drag = null
      if (!dragged && camera === restingDistance) return
      cancelAnimationFrame(frame)
      render()
      if (reducedMotion || event.type === 'pointercancel') {
        camera = restingDistance
        center(closest)
        render()
        setActive(closest)
        setMoving(false)
      } else {
        frame = requestAnimationFrame(animate)
      }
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
      if (index < 0) return
      cancelAnimationFrame(frame)
      camera = restingDistance
      center(index)
      render()
      setActive(index)
      setMoving(false)
    }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      // Leave room for the toolbar and the action panel on short screens.
      viewport = Math.max(1, width, height)
      const available = Math.max(132, height - 396)
      focalLength = Math.min(Math.min(width, height) * restingDistance / 1.4, available * 3)
      render()
      if (!drag) setActive(closest)
    })
    observer.observe(root)
    frame = requestAnimationFrame(() => setMoving(false))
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
  }, [layout, reducedMotion])

  return { container, active, moving }
}
