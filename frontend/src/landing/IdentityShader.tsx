import { useEffect, useRef, useState } from 'react'
import { type MotionValue, useReducedMotion } from 'framer-motion'

const vertexSource = `
attribute vec2 a_position;
varying vec2 v_uv;

void main() {
  v_uv = (a_position + 1.0) * 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const fragmentSource = `
precision mediump float;

uniform vec2 u_resolution;
uniform vec2 u_pointer;
uniform float u_time;
uniform float u_scroll;
varying vec2 v_uv;

float hash21(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32);
  return fract(point.x * point.y);
}

float noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  local = local * local * (3.0 - 2.0 * local);
  float a = hash21(cell);
  float b = hash21(cell + vec2(1.0, 0.0));
  float c = hash21(cell + vec2(0.0, 1.0));
  float d = hash21(cell + vec2(1.0, 1.0));
  return mix(mix(a, b, local.x), mix(c, d, local.x), local.y);
}

float fbm(vec2 point) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 4; octave++) {
    value += noise(point) * amplitude;
    point = mat2(1.62, 1.18, -1.18, 1.62) * point;
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / u_resolution.y;
  vec2 point = (uv - 0.5) * vec2(aspect, 1.0) * 2.0;
  float phase = u_time * 0.16 + u_scroll * 2.4;
  vec2 pointer = (u_pointer - 0.5) * vec2(0.28, 0.18);
  vec2 flow = point + pointer;
  flow += vec2(
    sin(flow.y * 2.4 + phase),
    cos(flow.x * 1.9 - phase * 0.82)
  ) * 0.12;
  float turbulence = fbm(flow * 1.65 + vec2(phase * 0.24, -phase * 0.16));
  flow += (turbulence - 0.5) * 0.34;

  vec2 core = flow - vec2(
    aspect * (0.32 + sin(phase * 0.55) * 0.08),
    0.08 + cos(phase * 0.7) * 0.12
  );
  core.x *= 0.76;
  float coreLight = exp(-dot(core, core) * 1.9);

  vec2 ribbon = flow - vec2(
    aspect * (0.66 + cos(phase * 0.42) * 0.1),
    -0.25 + sin(phase * 0.63) * 0.14
  );
  ribbon.y += sin(ribbon.x * 2.1 + phase) * 0.13;
  float ribbonLight = exp(-dot(ribbon * vec2(0.66, 1.15), ribbon * vec2(0.66, 1.15)) * 1.45);

  float haze = fbm(flow * 2.1 + vec2(-phase * 0.12, phase * 0.09));
  vec3 color = vec3(0.018, 0.026, 0.029);
  color += vec3(0.012, 0.065, 0.06) * smoothstep(0.38, 0.78, haze);
  color += vec3(0.015, 0.34, 0.29) * coreLight * 0.76;
  color += mix(vec3(0.014, 0.22, 0.2), vec3(0.07, 0.27, 0.19), smoothstep(0.15, 0.85, u_scroll)) * ribbonLight * 0.62;

  float particle = hash21(floor(uv * vec2(116.0, 76.0)));
  float sparkle = smoothstep(0.994, 1.0, particle) * (0.35 + 0.65 * sin(u_time * 0.4 + particle * 6.28));
  color += vec3(0.12, 0.42, 0.37) * max(0.0, sparkle) * 0.12;

  float vignette = 1.0 - smoothstep(0.45, 1.55, length(point * vec2(0.68, 0.82)));
  color *= 0.48 + vignette * 0.58;
  color *= 1.0 - smoothstep(-0.2, 1.2, -point.x) * 0.36;
  gl_FragColor = vec4(color, 1.0);
}
`

type IdentityShaderProps = {
  scrollProgress: MotionValue<number>
}

export default function IdentityShader({ scrollProgress }: IdentityShaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState(false)
  const reducedMotion = useReducedMotion() === true

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: 'low-power',
    })
    if (!gl) {
      console.warn('SYNAPSE landing shader unavailable; using the static visual fallback.')
      setFallback(true)
      return
    }

    const shaders: WebGLShader[] = []
    let program: WebGLProgram | null = null
    let buffer: WebGLBuffer | null = null
    let frame = 0

    try {
      const createShader = (kind: number, source: string) => {
        const shader = gl.createShader(kind)
        if (!shader) throw new Error('Unable to allocate a WebGL shader.')
        shaders.push(shader)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader) || 'Unknown shader compilation error.')
        }
        return shader
      }

      const vertexShader = createShader(gl.VERTEX_SHADER, vertexSource)
      const fragmentShader = createShader(gl.FRAGMENT_SHADER, fragmentSource)
      program = gl.createProgram()
      if (!program) throw new Error('Unable to allocate a WebGL program.')
      gl.attachShader(program, vertexShader)
      gl.attachShader(program, fragmentShader)
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'Unknown shader link error.')
      }

      buffer = gl.createBuffer()
      if (!buffer) throw new Error('Unable to allocate a WebGL vertex buffer.')
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      )

      gl.useProgram(program)
      const position = gl.getAttribLocation(program, 'a_position')
      gl.enableVertexAttribArray(position)
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

      const resolution = gl.getUniformLocation(program, 'u_resolution')
      const pointer = gl.getUniformLocation(program, 'u_pointer')
      const time = gl.getUniformLocation(program, 'u_time')
      const scroll = gl.getUniformLocation(program, 'u_scroll')
      if (!resolution || !pointer || !time || !scroll) {
        throw new Error('A required WebGL shader uniform was not linked.')
      }
      shaders.forEach(shader => gl.deleteShader(shader))
      shaders.length = 0

      const targetPointer = { x: 0.5, y: 0.5 }
      const currentPointer = { x: 0.5, y: 0.5 }
      let visible = document.visibilityState === 'visible'
      let startTime = 0

      const resize = () => {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1 : 1.25)
        const width = Math.max(1, Math.round(window.innerWidth * pixelRatio))
        const height = Math.max(1, Math.round(window.innerHeight * pixelRatio))
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width
          canvas.height = height
          gl.viewport(0, 0, width, height)
          gl.uniform2f(resolution, width, height)
        }
        if (reducedMotion) draw(0)
      }

      const draw = (timestamp: number) => {
        frame = 0
        if (!visible) return
        if (!startTime) startTime = timestamp
        currentPointer.x += (targetPointer.x - currentPointer.x) * 0.035
        currentPointer.y += (targetPointer.y - currentPointer.y) * 0.035
        gl.uniform2f(pointer, currentPointer.x, currentPointer.y)
        gl.uniform1f(time, reducedMotion ? 0 : (timestamp - startTime) / 1000)
        gl.uniform1f(scroll, reducedMotion ? 0 : scrollProgress.get())
        gl.drawArrays(gl.TRIANGLES, 0, 6)
        if (!reducedMotion && visible) frame = window.requestAnimationFrame(draw)
      }

      const handlePointer = (event: PointerEvent) => {
        targetPointer.x = Math.min(1, Math.max(0, event.clientX / window.innerWidth))
        targetPointer.y = 1 - Math.min(1, Math.max(0, event.clientY / window.innerHeight))
      }

      const handleVisibility = () => {
        visible = document.visibilityState === 'visible'
        if (!visible && frame) {
          window.cancelAnimationFrame(frame)
          frame = 0
        } else if (visible && reducedMotion) {
          draw(0)
        } else if (visible && !frame) {
          frame = window.requestAnimationFrame(draw)
        }
      }

      const handleContextLost = (event: Event) => {
        event.preventDefault()
        console.warn('SYNAPSE landing shader context was lost; using the static visual fallback.')
        if (frame) window.cancelAnimationFrame(frame)
        setFallback(true)
      }

      canvas.addEventListener('webglcontextlost', handleContextLost)
      window.addEventListener('resize', resize, { passive: true })
      window.addEventListener('pointermove', handlePointer, { passive: true })
      document.addEventListener('visibilitychange', handleVisibility)
      resize()
      if (reducedMotion) draw(0)
      else frame = window.requestAnimationFrame(draw)

      return () => {
        if (frame) window.cancelAnimationFrame(frame)
        canvas.removeEventListener('webglcontextlost', handleContextLost)
        window.removeEventListener('resize', resize)
        window.removeEventListener('pointermove', handlePointer)
        document.removeEventListener('visibilitychange', handleVisibility)
        if (buffer) gl.deleteBuffer(buffer)
        if (program) gl.deleteProgram(program)
      }
    } catch (error) {
      shaders.forEach(shader => gl.deleteShader(shader))
      if (buffer) gl.deleteBuffer(buffer)
      if (program) gl.deleteProgram(program)
      console.error('SYNAPSE landing shader initialization failed; using the static visual fallback.', error)
      setFallback(true)
    }
  }, [reducedMotion, scrollProgress])

  return (
    <div className={`landing-atmosphere ${fallback ? 'landing-atmosphere-fallback' : ''}`} aria-hidden="true">
      {!fallback && <canvas className="landing-shader-canvas" ref={canvasRef} />}
      <div className="landing-atmosphere-shade" />
    </div>
  )
}
