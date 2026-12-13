const PITCH = 48
export async function gpuEngine(canvas, onFailure) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) throw Error('WebGPU adapter unavailable')
  const timers = adapter.features.has('timestamp-query')
  const device = await adapter.requestDevice({ requiredFeatures: timers ? ['timestamp-query'] : [] })
  const querySet = timers && device.createQuerySet({ type: 'timestamp', count: 2 })
  const resolve =
    timers &&
    device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
  const readback =
    timers && device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
  const code = await (await fetch('sim.wgsl')).text()
  const module = device.createShaderModule({ code })
  const info = await module.getCompilationInfo()
  const errors = info.messages.filter((m) => m.type === 'error')
  if (errors.length) throw Error(errors.map((m) => m.lineNum + ' ' + m.message).join('\n'))
  const format = navigator.gpu.getPreferredCanvasFormat()
  const compute = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module, entryPoint: 'simulate' },
  })
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  const pipeline = {
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    primitive: { topology: 'triangle-strip' },
    fragment: {
      module,
      entryPoint: 'trace',
      targets: [{ format, blend: { color: blend, alpha: blend } }],
    },
  }
  const draw = await device.createRenderPipelineAsync(pipeline)
  const solid = await device.createRenderPipelineAsync({
    ...pipeline,
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal' },
  })
  let depth
  const ctx = canvas.getContext('webgpu')
  ctx.configure({ device, format, alphaMode: 'premultiplied' })
  const texture = device.createTexture({
    size: [640, 400],
    format: 'rgba8unorm',
    usage:
      GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const view = texture.createView()
  const group = (pipeline, entries) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: entries.flatMap((resource, binding) => (resource ? [{ binding, resource }] : [])),
    })
  device.lost.then(onFailure)
  device.onuncapturederror = (e) => onFailure(e.error)
  let pending = 0
  return {
    gpu: true,
    timers,
    ready: () => pending < 2,
    background(image) {
      device.queue.copyExternalImageToTexture({ source: image }, { texture }, [640, 400])
    },
    allocate(b) {
      device.pushErrorScope('out-of-memory')
      const uniform = device.createBuffer({
        size: 272,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      })
      const buffer = device.createBuffer({ size: b.capacity * PITCH, usage: GPUBufferUsage.STORAGE })
      device.popErrorScope().then((error) => {
        if (error) onFailure(error)
      })
      b.sim = group(compute, [{ buffer: uniform }, { buffer }])
      b.draw = group(draw, [{ buffer: uniform }, null, { buffer }, view, sampler])
      b.solid = group(solid, [{ buffer: uniform }, null, { buffer }, view, sampler])
      b.uniform = uniform
      b.release = () => {
        uniform.destroy()
        buffer.destroy()
      }
    },
    render(batches, s, pointer, dt, time, ratio) {
      const encoder = device.createCommandEncoder()
      const measure = timers && readback.mapState === 'unmapped' && time >= (this.nextSample || 0)
      const step = encoder.beginComputePass(
        measure ? { timestampWrites: { querySet, beginningOfPassWriteIndex: 0 } } : {},
      )
      step.setPipeline(compute)
      const data = new Float32Array([
        innerWidth,
        innerHeight,
        dt,
        time,
        ...pointer,
        s.radius,
        s.gravity,
        s.wind,
        s.turbulence / 100,
        s.strength / 100,
        s.drag,
        s.spin,
        s.power,
        s.bounce / 100,
        0,
        0,
        0,
        0,
        s.opacity / 100,
        s.rough / 100,
        s.metal / 100,
        s.ior,
        s.size,
        s.thickness / 100,
        s.variation / 100,
        s.shape,
        s.shine / 100,
        s.rays,
        s.transmission / 100,
        ratio,
        ...s.colors.flatMap((hex) =>
          [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1),
        ),
        0,
        0,
        0,
        0, // live edits
      ])
      for (const b of batches) {
        data.set([b.mode, b.seed, b.count, b.initialized], 16)
        data.set([b.age, s.power - (b.power ?? s.power), Number(b.group.live ?? false), 0], 64)
        device.queue.writeBuffer(b.uniform, 0, data)
        b.initialized = b.count
        b.power = s.power
        step.setBindGroup(0, b.sim)
        step.dispatchWorkgroups(Math.ceil(b.count / 128))
      }
      step.end()
      const opaque = s.opacity === 100
      if (opaque && (depth?.width !== canvas.width || depth?.height !== canvas.height)) {
        depth?.destroy()
        depth = device.createTexture({
          size: [canvas.width, canvas.height],
          format: 'depth24plus',
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        })
      }
      const pass = encoder.beginRenderPass({
        depthStencilAttachment: opaque
          ? {
              view: depth.createView(),
              depthClearValue: 1,
              depthLoadOp: 'clear',
              depthStoreOp: 'discard',
            }
          : undefined,
        timestampWrites: measure ? { querySet, endOfPassWriteIndex: 1 } : undefined,
        colorAttachments: [
          {
            view: ctx.getCurrentTexture().createView(),
            loadOp: 'clear',
            clearValue: [0, 0, 0, 0],
            storeOp: 'store',
          },
        ],
      })
      pass.setPipeline(opaque ? solid : draw)
      for (const b of batches) {
        pass.setBindGroup(0, opaque ? b.solid : b.draw)
        pass.draw(4, b.count)
      }
      pass.end()
      if (measure) {
        encoder.resolveQuerySet(querySet, 0, 2, resolve, 0)
        encoder.copyBufferToBuffer(resolve, 0, readback, 0, 16)
      }
      device.queue.submit([encoder.finish()])
      if (measure) {
        this.nextSample = time + 0.12
        readback.mapAsync(GPUMapMode.READ).then(() => {
          const times = new BigUint64Array(readback.getMappedRange())
          this.gpuTime = Number(times[1] - times[0]) / 1e6
          readback.unmap()
        }, onFailure)
      }
      pending++
      device.queue.onSubmittedWorkDone().then(() => pending--, onFailure)
    },
  }
}

// A 2D compatibility renderer for browsers without a usable WebGPU adapter.
export function cpuEngine(canvas) {
  const ctx = canvas.getContext('2d')
  const r = Math.random
  function spawn(b, i, power) {
    const a = (r() - 0.5) * 3.62
    const speed = (0.27 + 0.95 * Math.sqrt(r())) * Math.min(1500, innerHeight * 1.55)
    const launchX = ((Math.sin(a) * speed * innerWidth) / innerHeight) * 0.78
    const launchY = -Math.cos(a) * speed
    return {
      x: b.mode ? r() * innerWidth : innerWidth * 0.5 + (r() - 0.5) * 120,
      y: b.mode
        ? (b.mode === 1 && !b.group.live ? -1 : 1) * r() * innerHeight
        : innerHeight * 0.48 + (r() - 0.5) * 38,
      vx: b.mode ? r() * 80 - 40 : launchX * power,
      vy: b.mode ? r() * 120 + 70 : launchY * power,
      launchX,
      launchY,
      angle: r() * 6.28,
      phase: r() * 6.28,
      spin: r() * 10 - 5,
      size: r(),
      color: i % 8,
    }
  }
  return {
    gpu: false,
    limit: 60000,
    ready: () => true,
    background() {},
    allocate(b) {
      b.particles = []
      b.release = () => {}
    },
    render(batches, s, [mx, my, tool], dt, time, ratio) {
      ctx.resetTransform()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      for (const b of batches) {
        const step = dt * (b.mode === 2 ? 0.38 : 1)
        b.particles.length = b.count
        const delta = s.power - (b.power ?? s.power)
        for (let i = 0; i < b.count; i++) {
          if (i >= b.initialized) b.particles[i] = spawn(b, i, s.power)
          const p = b.particles[i]
          const flutter = Math.sin(time * 3 + p.phase + p.x * 0.009 + p.y * 0.004)
          const drag = s.drag * (1.35 + p.size + 0.65 * Math.abs(Math.cos(p.angle)))
          if (!b.mode && delta && i < b.initialized) {
            const impulse = delta * Math.exp(-drag * b.age)
            p.vx += p.launchX * impulse
            p.vy += p.launchY * impulse
          }
          let ax = s.wind * 48 * drag + flutter * s.turbulence * 3,
            ay = s.gravity * 55 + flutter * s.turbulence
          if (tool) {
            const dx = p.x - mx,
              dy = p.y - my,
              d = Math.hypot(dx, dy) || 1
            const f = (Math.max(0, 1 - d / s.radius) * s.strength * 50) / d
            ax += f * [0, dx, -dx, -dy - dx * 0.44, d][tool]
            ay += f * [0, dy, -dy, dx - dy * 0.44, -0.28 * d][tool]
          }
          p.vx = (p.vx + ax * step) / (1 + drag * step)
          p.vy = (p.vy + ay * step) / (1 + drag * step)
          p.x += p.vx * step
          p.y += p.vy * step
          p.angle += p.spin * step * s.spin
          if (step && s.bounce && p.y > innerHeight - 6 && p.vy > 0) {
            p.y = innerHeight - 6
            p.vy *= -s.bounce / 100
          }
          if (step && b.mode) {
            p.x = ((p.x + innerWidth + 60) % (innerWidth + 40)) - 20
            if (p.y > innerHeight + 25) p.y = -22
            if (p.y < -25 && s.gravity < 0) p.y = innerHeight + 21
          }
          if (p.y > innerHeight + 120 || p.y < -120 || p.x < -120 || p.x > innerWidth + 120) continue
          const h = s.size * ratio * (1 + (p.size - 0.5) * s.variation * 0.016)
          const w = h * [0.54, 0.81, 0.81, 0.31, 0.31 + 0.63 * p.size][s.shape]
          const l = h * [1, 0.81, 0.81, 1.52, 1][s.shape]
          const cos = Math.cos(p.angle),
            sin = Math.sin(p.angle)
          const tilt = Math.abs(Math.cos(p.angle * 0.71 + p.phase))
          ctx.setTransform(cos, sin, -sin, cos, p.x * ratio, p.y * ratio)
          ctx.scale(Math.max(0.04, s.thickness * 0.01, tilt), 1)
          ctx.globalAlpha = s.opacity / 100
          ctx.fillStyle = s.colors[p.color]
          if (s.shape === 2) {
            ctx.beginPath()
            ctx.arc(0, 0, w / 2, 0, Math.PI * 2)
            ctx.fill()
          } else ctx.fillRect(-w / 2, -l / 2, w, l)
          ctx.globalAlpha = Math.min(1, s.shine * 0.008 * (1 - s.rough * 0.008))
          ctx.fillStyle = 'white'
          if (s.shape !== 2) ctx.fillRect(-w / 2, -l / 2, w, Math.max(1, l * 0.09))
          ctx.globalAlpha = 1
        }
        b.initialized = b.count
        b.power = s.power
      }
    },
  }
}
