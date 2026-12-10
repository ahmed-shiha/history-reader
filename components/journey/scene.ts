import * as THREE from 'three'

// Side-view cartoon road. The runner moves right-to-left, matching Arabic reading direction.

export interface SceneState {
  wasting: boolean
  pace: number // current speed as a share of the daily maximum, 0–1
  hour: number // local time, 0–24
  ghostAheadMin: number | null // yesterday's self, in productive minutes ahead of me
  gateAheadMin: number // goal gate; negative once passed
  houses: number // winning days so far
}

const UNITS_PER_MIN = 0.08
const SPAN = 64 // scenery wraps around this width

const toonSteps = (() => {
  const t = new THREE.DataTexture(new Uint8Array([110, 180, 255]), 3, 1, THREE.RedFormat)
  t.minFilter = t.magFilter = THREE.NearestFilter
  t.needsUpdate = true
  return t
})

export function createScene(container: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#8fd3ff')
  scene.fog = new THREE.Fog('#8fd3ff', 30, 62)
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)

  const hemi = new THREE.HemisphereLight('#ffffff', '#6a8f55', 1.5)
  const sun = new THREE.DirectionalLight('#fff4d6', 1.6)
  sun.position.set(6, 10, 8)
  scene.add(hemi, sun)

  const gradient = toonSteps()
  const materials = new Map<string, THREE.MeshToonMaterial>()
  const toon = (color: string) => {
    let m = materials.get(color)
    if (!m) {
      m = new THREE.MeshToonMaterial({ color, gradientMap: gradient })
      materials.set(color, m)
    }
    return m
  }
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat)
    o.position.set(x, y, z)
    return o
  }
  const outlineMat = new THREE.MeshBasicMaterial({ color: '#16233b', side: THREE.BackSide })
  const outlined = (geo: THREE.BufferGeometry, mat: THREE.Material, grow = 1.07) => {
    const o = mesh(geo, mat)
    const line = mesh(geo, outlineMat)
    line.scale.setScalar(grow)
    o.add(line)
    return o
  }

  // ── Ground and road ────────────────────────────────────────────
  const ground = mesh(new THREE.PlaneGeometry(200, 120), toon('#7ed36b'), 0, -0.02, -20)
  ground.rotation.x = -Math.PI / 2
  const roadMat = new THREE.MeshToonMaterial({ color: '#59627a', gradientMap: gradient })
  const road = mesh(new THREE.PlaneGeometry(200, 4.4), roadMat)
  road.rotation.x = -Math.PI / 2
  scene.add(ground, road)

  const scrolling: THREE.Object3D[] = []
  const place = (o: THREE.Object3D, i: number, count: number) => {
    o.position.x = -SPAN / 2 + (i * SPAN) / count
    scrolling.push(o)
    scene.add(o)
    return o
  }

  const dashGeo = new THREE.BoxGeometry(1.1, 0.03, 0.16)
  for (let i = 0; i < 28; i++) place(mesh(dashGeo, toon('#fff7c2'), 0, 0.02, 0), i, 28)
  const curbGeo = new THREE.BoxGeometry(SPAN / 44, 0.22, 0.28)
  for (const z of [-2.3, 2.3]) {
    for (let i = 0; i < 44; i++) place(mesh(curbGeo, toon(i % 2 ? '#ff5d5d' : '#ffffff'), 0, 0.1, z), i, 44)
  }

  // Red mud under the runner while wasting
  const mud = new THREE.Group()
  const mudGeo = new THREE.BoxGeometry(0.55, 0.05, 4.2)
  for (let i = 0; i < 14; i++) mud.add(mesh(mudGeo, toon(i % 2 ? '#d93a3a' : '#8f2f2f'), (i - 6.5) * 0.55, 0.035, 0))
  scene.add(mud)

  // ── Scenery ────────────────────────────────────────────────────
  const trunk = new THREE.CylinderGeometry(0.13, 0.18, 0.9, 8)
  const crown = new THREE.IcosahedronGeometry(0.75, 1)
  const leaves = ['#2fbf71', '#ff9fb2', '#ffc93c', '#37b6a5']
  for (let i = 0; i < 18; i++) {
    const t = new THREE.Group()
    t.add(mesh(trunk, toon('#9a6234'), 0, 0.45, 0))
    const c = outlined(crown, toon(leaves[i % leaves.length]), 1.05)
    c.position.y = 1.35
    t.add(c)
    t.position.z = i % 3 === 0 ? 3.7 : -4.2 - ((i * 7) % 6)
    if (t.position.z > 0) t.scale.setScalar(0.55)
    place(t, i, 18)
  }

  // One house per winning day, up to what fits on screen
  const wall = new THREE.BoxGeometry(1.3, 1, 1.1)
  const roof = new THREE.ConeGeometry(1.1, 0.8, 4)
  const door = new THREE.BoxGeometry(0.32, 0.55, 0.05)
  const walls = ['#fff1d6', '#ffd6e0', '#d6ecff', '#e6ffd6']
  const roofs = ['#ff6b4a', '#7b61ff', '#ff9f1c', '#2d9cdb']
  const houses = Array.from({ length: 24 }, (_, i) => {
    const h = new THREE.Group()
    const r = mesh(roof, toon(roofs[i % 4]), 0, 1.4, 0)
    r.rotation.y = Math.PI / 4
    h.add(mesh(wall, toon(walls[(i * 3) % 4]), 0, 0.5, 0), r, mesh(door, toon('#7a4b1c'), 0, 0.28, 0.58))
    h.position.z = -3.3 - (i % 2) * 2.4
    h.visible = false
    // Spread early houses across the road rather than bunching them at one end
    place(h, (i * 7) % 24, 24)
    return h
  })

  const hillGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  for (let i = 0; i < 7; i++) {
    const hill = mesh(hillGeo, toon(i % 2 ? '#5cc46a' : '#8ee07a'))
    hill.scale.set(7 + (i % 3) * 2, 3 + ((i * 5) % 4), 4)
    hill.position.set(-33 + i * 11, 0, -19 - (i % 2) * 4)
    scene.add(hill)
  }

  const cloudMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: gradient, fog: false })
  const puff = new THREE.SphereGeometry(0.7, 12, 10)
  const clouds = Array.from({ length: 6 }, (_, i) => {
    const c = new THREE.Group()
    for (let j = 0; j < 3; j++) {
      const p = mesh(puff, cloudMat, (j - 1) * 0.75, j === 1 ? 0.28 : 0, 0)
      p.scale.setScalar(j === 1 ? 1.15 : 0.85)
      c.add(p)
    }
    c.position.set(-30 + i * 12, 6.2 + ((i * 3) % 3), -16)
    scene.add(c)
    return c
  })

  const starPos = new Float32Array(300)
  for (let i = 0; i < 100; i++) {
    starPos.set([((i * 37) % 80) - 40, 4 + ((i * 53) % 17), -28], i * 3)
  }
  const starGeo = new THREE.BufferGeometry()
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#fff6b0', size: 0.22, fog: false }))
  scene.add(stars)

  const orbMat = new THREE.MeshBasicMaterial({ color: '#ffd84d', fog: false })
  const orb = mesh(new THREE.SphereGeometry(1.1, 24, 18), orbMat, 0, 7, -24)
  scene.add(orb)

  // ── Runner ─────────────────────────────────────────────────────
  const runner = new THREE.Group()
  const bodyMat = new THREE.MeshToonMaterial({ color: '#2f7bff', gradientMap: gradient })
  const rolling = new THREE.Group()
  rolling.add(outlined(new THREE.SphereGeometry(1, 40, 30), bodyMat))
  const stripe = new THREE.TorusGeometry(1.005, 0.075, 8, 48)
  const s1 = mesh(stripe, toon('#ffd23f'))
  const s2 = mesh(stripe, toon('#ffffff'))
  s2.rotation.y = Math.PI / 2
  rolling.add(s1, s2)

  const face = new THREE.Group()
  const white = toon('#ffffff')
  const black = new THREE.MeshBasicMaterial({ color: '#10182b' })
  const eyeGeo = new THREE.SphereGeometry(0.27, 20, 16)
  const pupilGeo = new THREE.SphereGeometry(0.12, 14, 12)
  const eyes = [-0.31, 0.31].map((x) => {
    const eye = new THREE.Group()
    const ball = outlined(eyeGeo, white, 1.09)
    ball.scale.set(1, 1.2, 0.7)
    eye.add(ball, mesh(pupilGeo, black, 0, 0, 0.2))
    eye.position.set(x, 0.24, 1.03)
    face.add(eye)
    return eye
  })
  const mouth = mesh(new THREE.TorusGeometry(0.3, 0.055, 8, 24, Math.PI), black, 0, -0.2, 1.08)
  face.add(mouth)
  face.rotation.y = -0.42 // glance towards the running direction

  const shoeGeo = new THREE.SphereGeometry(0.34, 18, 14)
  const shoes = [0.55, -0.55].map((z) => {
    const shoe = outlined(shoeGeo, toon('#ff4d4d'), 1.1)
    shoe.scale.set(1.35, 0.65, 0.85)
    shoe.position.z = z
    runner.add(shoe)
    return shoe
  })
  const body = new THREE.Group()
  body.add(rolling, face)
  runner.add(body)
  scene.add(runner)

  const ghostMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: gradient, transparent: true, opacity: 0.55 })
  const ghost = new THREE.Group()
  ghost.add(mesh(new THREE.SphereGeometry(0.7, 24, 18), ghostMat))
  for (const x of [-0.22, 0.22]) ghost.add(mesh(pupilGeo, black, x, 0.12, 0.66))
  ghost.position.z = -1.45
  scene.add(ghost)

  const gate = new THREE.Group()
  const post = new THREE.CylinderGeometry(0.13, 0.13, 3.8, 10)
  gate.add(mesh(post, toon('#ffb703'), 0, 1.9, -2.2), mesh(post, toon('#ffb703'), 0, 1.9, 2.2))
  const check = new THREE.BoxGeometry(0.18, 0.28, 0.4)
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 11; i++) {
      gate.add(mesh(check, toon((i + row) % 2 ? '#16233b' : '#ffffff'), 0, 3.55 + row * 0.28, -2 + i * 0.4))
    }
  }
  scene.add(gate)

  // Speed lines
  const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 })
  const lineGeo = new THREE.BoxGeometry(1.7, 0.035, 0.035)
  const lines = Array.from({ length: 12 }, (_, i) => {
    const l = mesh(lineGeo, lineMat, 2 + ((i * 17) % 12), 0.4 + ((i * 7) % 11) * 0.22, ((i * 5) % 5) - 2)
    scene.add(l)
    return l
  })

  // Flame behind the ball while it accelerates; brake smoke while it slows down
  const flame = new THREE.Group()
  const flameParts = [['#ff5a1f', 0.75, 2.6], ['#ffb703', 0.52, 1.9], ['#fff3a0', 0.28, 1.2]] as const
  flameParts.forEach(([color, radius, length]) => {
    const cone = mesh(new THREE.ConeGeometry(radius, length, 16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88 }))
    cone.rotation.z = -Math.PI / 2 // tip points backwards
    cone.position.x = length / 2
    flame.add(cone)
  })
  flame.position.set(0.8, 1.3, -0.25)
  scene.add(flame)

  const smokeGeo = new THREE.SphereGeometry(0.34, 10, 8)
  const smoke = Array.from({ length: 14 }, () => {
    const puffMesh = mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: '#5b5f6e', transparent: true, depthWrite: false }))
    scene.add(puffMesh)
    return puffMesh
  })

  // ── Confetti ───────────────────────────────────────────────────
  const confettiGeo = new THREE.PlaneGeometry(0.18, 0.28)
  const confetti = Array.from({ length: 90 }, (_, i) => {
    const c = mesh(confettiGeo, new THREE.MeshBasicMaterial({
      color: ['#ff4d6d', '#ffd23f', '#2f7bff', '#2fbf71', '#9b5de5'][i % 5],
      side: THREE.DoubleSide,
    }))
    c.visible = false
    scene.add(c)
    return c
  })
  let confettiTime = 0

  // ── State and animation ────────────────────────────────────────
  let state: SceneState = { wasting: false, pace: 0, hour: 12, ghostAheadMin: null, gateAheadMin: 999, houses: 0 }
  let speed = 3
  let stride = 0
  let thrust = 0 // eases towards 1 when speeding up
  let brake = 0 // eases towards 1 when slowing down
  let time = 0
  let frame = 0
  let last = performance.now()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const skies: [number, string][] = [
    [0, '#17204a'], [5, '#2c3a73'], [6.5, '#ffb38a'], [9, '#8fd3ff'],
    [15, '#7cc8ff'], [17.8, '#ffa86b'], [19.5, '#4a3f8c'], [21, '#17204a'], [24, '#17204a'],
  ]
  const sky = new THREE.Color()
  function paintSky(hour: number) {
    const i = Math.max(1, skies.findIndex(([h]) => h >= hour))
    const [h0, c0] = skies[i - 1]
    const [h1, c1] = skies[i]
    sky.set(c0).lerp(new THREE.Color(c1), (hour - h0) / (h1 - h0 || 1))
    ;(scene.background as THREE.Color).copy(sky)
    ;(scene.fog as THREE.Fog).color.copy(sky)
    const night = hour < 6 || hour > 19
    stars.visible = night
    orbMat.color.set(night ? '#f4f1d0' : '#ffd84d')
    hemi.intensity = night ? 0.95 : 1.5
    sun.intensity = night ? 0.8 : 1.6
    const dayPart = night ? ((hour + 5) % 24) / 11 : (hour - 6) / 13
    orb.position.x = 17 - 34 * Math.min(1, Math.max(0, dayPart))
  }

  function resize() {
    const w = container.clientWidth
    const h = container.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    // Pull back on narrow screens so the road stays in view
    const back = Math.max(1, 1.35 / camera.aspect)
    camera.position.set(0, 3.6 + back, 11 * Math.min(back, 1.7))
    camera.lookAt(0, 1.7, 0)
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    time += dt
    const { wasting } = state
    // Ramp at a steady rate so the speeding up and slowing down can be watched.
    // Braking is faster than accelerating, like the equation.
    const target = reduced ? 0 : wasting ? 0.4 + state.pace * 2 : 6 + state.pace * 18
    speed = wasting ? Math.max(target, speed - 2.2 * dt) : Math.min(target, speed + 1.1 * dt)
    // Waste always reads as braking; production always reads as pushing forward
    thrust += ((wasting || reduced ? 0 : 1) - thrust) * Math.min(1, dt * 2)
    brake += ((wasting && !reduced ? 1 : 0) - brake) * Math.min(1, dt * 2)
    stride += speed * dt
    const fast = Math.min(1, speed / 20)

    const flicker = 1 + Math.sin(time * 37) * 0.1 + Math.sin(time * 23) * 0.07
    flame.scale.set(Math.max(0.01, thrust * (0.35 + fast * 1.5) * flicker), Math.max(0.01, thrust * (0.55 + fast * 0.5)), thrust)
    flame.visible = thrust > 0.05

    smoke.forEach((puffMesh, i) => {
      const age = (time * 1.1 + i / smoke.length) % 1
      // Thrown forward from the skidding shoes, then rising
      puffMesh.position.set(-0.7 - age * 3.2, 0.25 + age * (1 + (i % 3) * 0.5), ((i % 5) - 2) * 0.35)
      puffMesh.scale.setScalar(0.4 + age * 1.5)
      ;(puffMesh.material as THREE.MeshBasicMaterial).opacity = brake * (1 - age) * 0.75
      puffMesh.visible = brake > 0.05
    })

    // Wider view at high speed
    const fov = 40 + fast * 12
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }

    for (const o of scrolling) {
      o.position.x += speed * dt
      if (o.position.x > SPAN / 2) o.position.x -= SPAN
    }
    clouds.forEach((c) => {
      c.position.x += (0.25 + speed * 0.05) * dt
      if (c.position.x > 34) c.position.x = -34
    })

    rolling.rotation.z += speed * dt
    const bounce = wasting ? 0 : Math.abs(Math.sin(time * 9)) * 0.14 * Math.min(1, speed / 6)
    body.position.y = (wasting ? 1.08 : 1.38) + bounce
    // Leans into the run, rocks back when braking
    body.rotation.z = thrust * (0.08 + fast * 0.32) - brake * (0.36 + Math.sin(time * 14) * 0.05)
    body.scale.set(wasting ? 1.07 : 1, wasting ? 0.9 : 1, 1)
    bodyMat.color.lerp(new THREE.Color(wasting ? '#8a8fa6' : '#2f7bff'), Math.min(1, dt * 3))
    shoes.forEach((shoe, i) => {
      const phase = stride * 1.5 + i * Math.PI
      shoe.position.x = wasting ? (i ? -0.55 : -1) : Math.cos(phase) * 0.75
      shoe.position.y = wasting ? 0.2 : 0.24 + Math.max(0, Math.sin(phase)) * 0.45
    })
    const blink = time % 3.6 < 0.12 ? 0.12 : 1
    eyes.forEach((e) => (e.scale.y = wasting ? 0.5 : blink))
    mouth.rotation.z = wasting ? 0 : Math.PI
    mouth.position.y = wasting ? -0.45 : -0.2
    mud.visible = wasting

    ghost.visible = state.ghostAheadMin !== null
    const ghostX = -THREE.MathUtils.clamp((state.ghostAheadMin ?? 0) * UNITS_PER_MIN, -5.5, 5.5)
    // Keep the ghost from hiding inside the runner when they are level
    const gx = Math.abs(ghostX) < 2 ? (ghostX > 0 ? 2 : -2) : ghostX
    ghost.position.x += (gx - ghost.position.x) * Math.min(1, dt * 2)
    ghost.position.y = 1.2 + Math.sin(time * 3) * 0.15

    const gateX = -state.gateAheadMin * UNITS_PER_MIN
    gate.position.x = gateX
    gate.visible = Math.abs(gateX) < 28

    lineMat.opacity = thrust * Math.min(1, fast * 1.4) * 0.85
    lines.forEach((l) => {
      l.scale.x = 0.4 + fast * 2.2
      l.position.x += speed * 1.6 * dt
      if (l.position.x > 12) l.position.x = 1.6
    })

    if (confettiTime > 0) {
      confettiTime -= dt
      confetti.forEach((c, i) => {
        c.position.y -= (1.8 + (i % 5) * 0.3) * dt
        c.rotation.x += dt * (2 + (i % 3))
        c.rotation.y += dt * 3
        if (c.position.y < 0) c.position.y += 7
        c.visible = confettiTime > 0
      })
    }
    renderer.render(scene, camera)
  }
  paintSky(state.hour)
  frame = requestAnimationFrame(tick)

  return {
    update(next: SceneState) {
      state = next
      paintSky(next.hour)
      houses.forEach((h, i) => (h.visible = i < next.houses))
    },
    celebrate() {
      confettiTime = 7
      confetti.forEach((c, i) => c.position.set(((i * 29) % 120) / 10 - 6, 3 + ((i * 13) % 50) / 10, ((i * 7) % 30) / 10 - 1))
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose()
          ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose())
        }
      })
      gradient.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
