import React, { useState, useEffect, useRef, useMemo } from 'react';
import { HuskyLogo } from './HuskyLogo';
import { HuskLoadingAnimation } from './HuskLoadingAnimation';
import {
  X,
  Play,
  RotateCcw,
  Code2,
  Gamepad2,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Download,
  ExternalLink,
  Sparkles,
  Square,
  Send,
  Monitor,
  Smartphone,
  Columns,
  Eye,
  Sun,
  Camera,
  Sliders,
  Loader2,
  AlertCircle,
  MessageSquarePlus,
} from 'lucide-react';
import { ExtensionPermission, WebSearchMode } from '../types';
import { getWorkspaceClientId } from '../utils/workspaceStorage';

interface GameStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendToChat?: (title: string, markdownContent: string) => void;
  webSearchMode?: WebSearchMode;
  extensionPermissions?: ExtensionPermission[];
  authToken?: string | null;
}

type EngineMode = 'webgl' | 'ue5-cpp';
type ViewSplit = 'split' | 'viewport' | 'code';
type MobileTab = 'setup' | 'viewport' | 'code';
type LightingPreset = 'lumen-sunset' | 'neon-night' | 'golden-hour' | 'cyber-rain';
type CameraRig = 'third-person' | 'first-person' | 'top-down' | 'flight';

interface CodeFileTab {
  filename: string;
  language: string;
  code: string;
}

const STARTER_UNREAL_GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HUSKGENIX · 3D Sandbox</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #0c1018; font-family: system-ui, -apple-system, sans-serif; color: #f8fafc; }
    #game-canvas { width: 100%; height: 100%; display: block; outline: none; }
    .hud { position: fixed; inset: 0; pointer-events: none; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; }
    .row { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .glass { background: rgba(12, 16, 24, 0.85); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; padding: 8px 12px; font-size: 12px; }
    .metric { font-family: ui-monospace, monospace; font-size: 26px; font-weight: 700; color: #38bdf8; line-height: 1.1; }
    .btn { pointer-events: auto; background: rgba(24, 30, 44, 0.92); border: 1px solid rgba(56, 189, 248, 0.35); color: #e2e8f0; padding: 6px 11px; border-radius: 8px; font-size: 11px; font-weight: 600; cursor: pointer; }
    .btn:hover { background: rgba(37, 99, 235, 0.85); color: #fff; }
  </style>
</head>
<body>
  <canvas id="game-canvas" tabindex="0"></canvas>
  <div class="hud">
    <div class="row">
      <div class="glass">
        <div style="font-weight:700;color:#fff;">HUSKGENIX · 3D Showcase</div>
        <div style="color:#94a3b8;font-size:11px;margin-top:2px;">PBR Materials · Soft Shadows · ACES Filmic</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn" id="cam-btn">Camera [C]</button>
        <button class="btn" id="reset-btn">Reset [R]</button>
      </div>
    </div>
    <div class="row" style="align-items:flex-end;">
      <div class="glass">
        <div style="font-size:10px;color:#94a3b8;letter-spacing:0.06em;">SPEED</div>
        <div class="metric"><span id="hud-speed">0</span> <span style="font-size:12px;color:#cbd5e1;">km/h</span></div>
        <div style="font-size:11px;color:#38bdf8;margin-top:2px;">Gates: <span id="hud-score">0</span></div>
      </div>
      <div class="glass" style="color:#cbd5e1;font-size:11px;">
        WASD / Arrows: Drive · Space: Nitro · C: Camera
      </div>
    </div>
  </div>
  <script>
    const canvas = document.getElementById('game-canvas');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131926);
    scene.fog = new THREE.FogExp2(0x131926, 0.0052);

    const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 650);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x111827, 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffb878, 1.75);
    sunLight.position.set(55, 80, 42);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -95;
    sunLight.shadow.camera.right = 95;
    sunLight.shadow.camera.top = 95;
    sunLight.shadow.camera.bottom = -95;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const roadCanvas = document.createElement('canvas');
    roadCanvas.width = 256;
    roadCanvas.height = 256;
    const ctx = roadCanvas.getContext('2d');
    ctx.fillStyle = '#141923';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);
    const groundTex = new THREE.CanvasTexture(roadCanvas);
    groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(70, 70);
    groundTex.encoding = THREE.sRGBEncoding;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.34, metalness: 0.25 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    for (let i = 0; i < 48; i++) {
      const w = 7 + (i % 4) * 3.5;
      const h = 12 + (i % 7) * 8;
      const d = 7 + ((i + 1) % 4) * 3.5;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x1e293b : 0x263144,
        roughness: 0.42,
        metalness: 0.55,
      });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      const a = (i / 48) * Math.PI * 2;
      const r = 42 + (i % 5) * 28;
      b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
    }

    const car = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.72, 4.4),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.82, roughness: 0.18 })
    );
    body.position.y = 0.68;
    body.castShadow = true;
    car.add(body);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 0.52, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.9, roughness: 0.08 })
    );
    canopy.position.set(0, 1.24, -0.2);
    canopy.castShadow = true;
    car.add(canopy);

    const tailStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.12, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.2 })
    );
    tailStrip.position.set(0, 0.78, -2.21);
    car.add(tailStrip);

    const wheels = [];
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 20);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7, metalness: 0.3 });
    [[-1.08, 0.42, 1.35], [1.08, 0.42, 1.35], [-1.08, 0.42, -1.35], [1.08, 0.42, -1.35]].forEach((p) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(p[0], p[1], p[2]);
      w.castShadow = true;
      car.add(w);
      wheels.push(w);
    });
    scene.add(car);

    const gate = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.22, 16, 42),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 2.0 })
    );
    let score = 0;
    function spawnGate() {
      const a = Math.random() * Math.PI * 2;
      const r = 24 + Math.random() * 65;
      gate.position.set(Math.cos(a) * r, 2.5, Math.sin(a) * r);
    }
    spawnGate();
    scene.add(gate);

    const keys = {};
    let camMode = 0;
    canvas.addEventListener('pointerdown', () => canvas.focus());
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;
      if (e.code === 'KeyC') camMode = (camMode + 1) % 2;
      if (e.code === 'KeyR') resetCar();
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });

    function resetCar() {
      car.position.set(0, 0, 0);
      car.rotation.y = 0;
      speed = 0;
    }

    document.getElementById('cam-btn').onclick = () => { camMode = (camMode + 1) % 2; canvas.focus(); };
    document.getElementById('reset-btn').onclick = () => { resetCar(); canvas.focus(); };

    let speed = 0;
    const clock = new THREE.Clock();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const desiredPos = new THREE.Vector3();
    const targetOffset = new THREE.Vector3();
    const lookAhead = new THREE.Vector3();

    function animate() {
      requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.08);
      const boost = keys['Space'] ? 1.55 : 1.0;

      if (keys['KeyW'] || keys['ArrowUp']) speed += 32 * boost * dt;
      else if (keys['KeyS'] || keys['ArrowDown']) speed -= 42 * dt;
      else speed *= Math.pow(0.96, dt * 60);

      speed = Math.max(-18, Math.min(58 * boost, speed));
      const steer = (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0) - (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0);
      if (Math.abs(speed) > 0.35) {
        car.rotation.y += steer * 2.2 * (speed >= 0 ? 1 : -1) * dt;
      }

      const move = speed * dt;
      car.translateZ(move);
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].rotation.x += move / 0.42;
      }
      gate.rotation.y += dt * 1.6;

      if (car.position.distanceTo(gate.position) < 4.5) {
        score += 1;
        document.getElementById('hud-score').innerText = score;
        spawnGate();
      }

      if (camMode === 0) targetOffset.set(0, 3.6, -8.6);
      else targetOffset.set(0, 1.75, 0.35);
      targetOffset.applyAxisAngle(yAxis, car.rotation.y);
      desiredPos.copy(car.position).add(targetOffset);
      camera.position.lerp(desiredPos, 0.14);

      lookAhead.set(0, 1.25, camMode === 0 ? 7 : 18).applyAxisAngle(yAxis, car.rotation.y).add(car.position);
      camera.lookAt(lookAhead);

      document.getElementById('hud-speed').innerText = Math.round(Math.abs(speed) * 3.6);
      renderer.render(scene, camera);
    }
    animate();

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  </script>
</body>
</html>`;

const GENRE_PRESETS: Array<{
  id: string;
  label: string;
  badge?: string;
  mode: EngineMode;
  lighting: LightingPreset;
  camera: CameraRig;
  prompt: string;
  starterTabs?: CodeFileTab[];
  starterViewportHtml?: string;
}> = [
  {
    id: 'gta-city',
    label: 'Open-World City Driver',
    mode: 'webgl',
    lighting: 'neon-night',
    camera: 'third-person',
    prompt:
      'Build a GTA-style open-world city driving game with Three.js, realistic sports car physics and drift, glowing skyscrapers, ambient traffic cars, nitro boost, police radar minimap, and Web Audio engine sounds.',
  },
  {
    id: 'fps-arena',
    label: 'Tactical FPS Arena',
    mode: 'webgl',
    lighting: 'lumen-sunset',
    camera: 'first-person',
    prompt:
      'Build a playable 3D First-Person Shooter combat arena in Three.js with WASD movement, mouse look, raycast plasma rifle, glowing muzzle flash, moving enemy combat drones with health bars, wave counter, and crosshair HUD.',
  },
  {
    id: 'cyber-racer',
    label: 'Cyberpunk Highway Racer',
    mode: 'webgl',
    lighting: 'cyber-rain',
    camera: 'third-person',
    prompt:
      'Build a rainy neon cyberpunk highway racing game in Three.js with wet reflective road asphalt, nitro boost speed lines, obstacle traffic lanes to dodge, score multiplier, and synth audio.',
  },
  {
    id: 'space-combat',
    label: '6-DOF Space Dogfight',
    mode: 'webgl',
    lighting: 'neon-night',
    camera: 'flight',
    prompt:
      'Build a 3D Space Starfighter dogfight game in Three.js with pitch/yaw/roll controls, glowing laser cannons, destructible asteroid belt, enemy fighter waves, shield bar, and targeting reticle.',
  },
  {
    id: 'ue5-traffic',
    label: 'UE5 Open-World Traffic & Police C++',
    mode: 'ue5-cpp',
    lighting: 'lumen-sunset',
    camera: 'third-person',
    prompt:
      'Generate production-ready Unreal Engine 5 C++ (.h and .cpp) classes for a spline-based Open-World Traffic System with Chaos Vehicles and object pooling, plus a 1-to-5 Star Police AI Perception & EQS Pursuit system.',
  },
];

function extractGeneratedFiles(markdown: string, engineMode: EngineMode): {
  htmlCode: string | null;
  files: CodeFileTab[];
} {
  const cleanMarkdown = markdown
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^\s*<(?:thinking|think)>[\s\S]*?(?=(```|<!DOCTYPE|<html|$))/i, '')
    .trim();
  const regex = /```([a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)(?:```|$)/g;
  const files: CodeFileTab[] = [];
  let htmlCode: string | null = null;
  let match: RegExpExecArray | null;
  let index = 1;

  while ((match = regex.exec(cleanMarkdown)) !== null) {
    const lang = (match[1] || 'plaintext').toLowerCase();
    const content = match[2].trim();
    if (!content) continue;

    if (
      (lang === 'html' || lang === 'htm' || /<!DOCTYPE html|<html[\s>]/i.test(content)) &&
      !htmlCode
    ) {
      htmlCode = content;
    }

    const firstLineMatch = content.match(/^\/\/\s*([^\s]+\.(?:h|cpp|cs|glsl|hlsl|html|ts))/i);
    let filename = firstLineMatch ? firstLineMatch[1] : '';
    if (!filename) {
      if (lang === 'html' || lang === 'htm') filename = 'index.html';
      else if (lang === 'cpp' || lang === 'c++') {
        filename = `Source_${index}.${content.includes('#pragma once') ? 'h' : 'cpp'}`;
      } else {
        filename = `Module_${index}.${lang}`;
      }
    }

    files.push({
      filename,
      language: lang,
      code: content,
    });
    index++;
  }

  // Fallback if model returned raw HTML without code fences
  if (!htmlCode && engineMode === 'webgl') {
    const doctypeIdx = cleanMarkdown.search(/<!DOCTYPE html/i);
    const htmlTagIdx = cleanMarkdown.search(/<html[\s>]/i);
    const startIdx = doctypeIdx !== -1 ? doctypeIdx : htmlTagIdx;
    if (startIdx !== -1) {
      htmlCode = cleanMarkdown.slice(startIdx).trim();
      files.push({ filename: 'index.html', language: 'html', code: htmlCode });
    }
  }

  return { htmlCode, files };
}

/**
 * Ensures Three.js r128 compatibility, prevents keyboard scroll/focus glitches,
 * and surfaces runtime JS errors directly in the viewport rather than failing silently.
 */
function enhanceViewportHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return '';

  // Normalize Three.js r152+ colorSpace APIs to r128 encoding equivalents if generated
  const normalized = rawHtml
    .replace(/\.outputColorSpace\s*=\s*THREE\.SRGBColorSpace/g, '.outputEncoding = THREE.sRGBEncoding')
    .replace(/\.colorSpace\s*=\s*THREE\.SRGBColorSpace/g, '.encoding = THREE.sRGBEncoding');

  const guardScript = `<script>
(function(){
  if (window.__husk9GuardInstalled) return;
  window.__husk9GuardInstalled = true;
  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[String(k)]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { var keys = Object.keys(store); return keys[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function(prop) {
    try {
      var s = window[prop];
      var t = '__husk9_test__';
      s.setItem(t, '1');
      s.removeItem(t);
    } catch (_) {
      try {
        Object.defineProperty(window, prop, { configurable: true, value: makeMemoryStorage() });
      } catch (__) {}
    }
  });
  function showRuntimeError(msg) {
    try {
      if (document.getElementById('husk9-runtime-err')) return;
      var el = document.createElement('div');
      el.id = 'husk9-runtime-err';
      el.style.cssText = 'position:fixed;bottom:14px;left:14px;right:14px;z-index:99999;background:rgba(127,29,29,0.94);color:#fecaca;border:1px solid rgba(248,113,113,0.45);border-radius:10px;padding:10px 14px;font:12px/1.4 system-ui,sans-serif;display:flex;justify-content:space-between;align-items:center;gap:12px;';
      var span = document.createElement('span');
      span.textContent = 'Viewport Runtime Error: ' + msg;
      var btn = document.createElement('button');
      btn.textContent = 'Dismiss';
      btn.style.cssText = 'background:rgba(0,0,0,0.35);color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:4px 10px;cursor:pointer;font-size:11px;flex-shrink:0;';
      btn.onclick = function(){ el.remove(); };
      el.appendChild(span);
      el.appendChild(btn);
      (document.body || document.documentElement).appendChild(el);
    } catch (_) {}
  }
  window.addEventListener('error', function(e) {
    if (e && e.message) showRuntimeError(e.message);
  });
  window.addEventListener('unhandledrejection', function(e) {
    if (e && e.reason) showRuntimeError(e.reason.message || String(e.reason));
  });
  window.addEventListener('pointerdown', function() {
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
    window.focus();
  });
  window.addEventListener('keydown', function(e) {
    var tag = e.target && e.target.tagName ? e.target.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
  }, { passive: false });
})();
</script>`;

  if (/<head[^>]*>/i.test(normalized)) {
    return normalized.replace(/<head([^>]*)>/i, `<head$1>\n${guardScript}`);
  }
  return `${guardScript}\n${normalized}`;
}

export const GameStudioModal: React.FC<GameStudioModalProps> = ({
  isOpen,
  onClose,
  onSendToChat,
  webSearchMode = 'auto',
  extensionPermissions,
  authToken,
}) => {
  const [engineMode, setEngineMode] = useState<EngineMode>('webgl');
  const [viewSplit, setViewSplit] = useState<ViewSplit>('split');
  const [mobileTab, setMobileTab] = useState<MobileTab>('viewport');
  const [deviceSize, setDeviceSize] = useState<'desktop' | 'mobile'>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [prompt, setPrompt] = useState(GENRE_PRESETS[0].prompt);
  const [modificationPrompt, setModificationPrompt] = useState('');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('lumen-sunset');
  const [cameraRig, setCameraRig] = useState<CameraRig>('third-person');
  const [features, setFeatures] = useState({
    pbr: true,
    shadows: true,
    volumetricFog: true,
    audio: true,
    hud: true,
  });

  const [editorCode, setEditorCode] = useState<string>(STARTER_UNREAL_GAME_HTML);
  const [activeViewportCode, setActiveViewportCode] = useState<string>(STARTER_UNREAL_GAME_HTML);
  const [codeTabs, setCodeTabs] = useState<CodeFileTab[]>([
    { filename: 'index.html', language: 'html', code: STARTER_UNREAL_GAME_HTML },
  ]);
  const [activeTabIndex, setActiveTabIndex] = useState(0);
  const [rawResponseMarkdown, setRawResponseMarkdown] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamChars, setStreamChars] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [viewportKey, setViewportKey] = useState(0);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Lock background page scroll while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        if (isFullscreen) setIsFullscreen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isGenerating, isFullscreen, onClose]);

  const currentTab = codeTabs[activeTabIndex] || codeTabs[0];

  const lineCount = useMemo(() => {
    return editorCode ? editorCode.split('\n').length : 0;
  }, [editorCode]);

  const viewportSrcDoc = useMemo(() => {
    return enhanceViewportHtml(activeViewportCode);
  }, [activeViewportCode]);

  if (!isOpen) return null;

  const getSyncedTabs = () => {
    return codeTabs.map((t, i) => (i === activeTabIndex ? { ...t, code: editorCode } : t));
  };

  const handleSelectPreset = (preset: (typeof GENRE_PRESETS)[number]) => {
    setError(null);
    setEngineMode(preset.mode);
    setLightingPreset(preset.lighting);
    setCameraRig(preset.camera);
    setPrompt(preset.prompt);

    if (preset.starterTabs && preset.starterTabs.length > 0) {
      setRawResponseMarkdown('');
      setCodeTabs(preset.starterTabs);
      setActiveTabIndex(0);
      setEditorCode(preset.starterTabs[0].code);
      if (preset.starterViewportHtml) {
        setActiveViewportCode(preset.starterViewportHtml);
        setViewportKey((k) => k + 1);
      }
      setViewSplit('split');
      setMobileTab('viewport');
      return;
    }

    if (preset.mode === 'ue5-cpp') {
      setViewSplit('code');
      setMobileTab('setup');
    } else if (viewSplit === 'code') {
      setViewSplit('split');
    }
  };

  const handleGenerate = async (isModification = false) => {
    const activeText = isModification ? modificationPrompt.trim() : prompt.trim();
    if (!activeText || isGenerating) return;

    setError(null);
    setIsGenerating(true);
    setStreamChars(0);

    // On mobile/tablet, immediately switch to the target output view so the user sees progress & result
    setMobileTab(engineMode === 'webgl' ? 'viewport' : 'code');

    const syncedTabs = getSyncedTabs();
    const htmlTab = syncedTabs.find(
      (t) => t.language === 'html' || t.language === 'htm' || /<!DOCTYPE html|<html/i.test(t.code)
    );
    const existingPayload = isModification
      ? engineMode === 'webgl'
        ? htmlTab?.code || editorCode
        : syncedTabs.map((t) => `// ${t.filename}\n${t.code}`).join('\n\n')
      : '';

    const controller = new AbortController();
    abortRef.current = controller;
    let accumulated = '';
    let lastProgressUpdate = 0;

    try {
      const res = await fetch('/api/rio/game-studio', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Husk9-Workspace-Id': getWorkspaceClientId(),
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: prompt.trim(),
          modificationPrompt: isModification ? activeText : '',
          existingCode: existingPayload,
          engineMode,
          lightingPreset,
          cameraRig,
          features,
          webSearchMode,
          extensionPermissions,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server error (${res.status})`);
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder('utf-8');

      const processLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('data: ')) return false;
        const payload = trimmed.slice(6).trim();
        if (payload === '[DONE]') return true;

        let parsed: { text?: string; error?: string } | null = null;
        try {
          parsed = JSON.parse(payload);
        } catch {
          return false;
        }
        if (parsed?.error) {
          throw new Error(parsed.error);
        }
        if (parsed?.text) {
          accumulated += parsed.text;
          const now = Date.now();
          if (now - lastProgressUpdate > 140) {
            lastProgressUpdate = now;
            setStreamChars(accumulated.length);
          }
        }
        return false;
      };

      if (reader) {
        let buffer = '';
        let streamDone = false;
        while (!streamDone) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (processLine(line)) {
              streamDone = true;
              break;
            }
          }
        }
        if (!streamDone && buffer.trim()) {
          processLine(buffer);
        }
      }

      setStreamChars(accumulated.length);
      setRawResponseMarkdown(accumulated);
      const { htmlCode, files } = extractGeneratedFiles(accumulated, engineMode);

      if (files.length === 0 && !htmlCode) {
        throw new Error('No runnable game code was returned. Please retry or adjust your prompt.');
      }

      if (engineMode === 'webgl') {
        if (!htmlCode) {
          throw new Error('Generated response did not contain runnable HTML5 game code.');
        }
        const resolvedTabs =
          files.length > 0
            ? files
            : [{ filename: 'index.html', language: 'html', code: htmlCode }];
        const htmlIdx = resolvedTabs.findIndex(
          (f) => f.language === 'html' || f.language === 'htm' || /<!DOCTYPE html|<html/i.test(f.code)
        );
        const targetIdx = htmlIdx >= 0 ? htmlIdx : 0;
        setCodeTabs(resolvedTabs);
        setActiveTabIndex(targetIdx);
        setEditorCode(resolvedTabs[targetIdx].code);
        setActiveViewportCode(htmlCode);
        setViewportKey((k) => k + 1);
        if (viewSplit === 'code') setViewSplit('split');
        setMobileTab('viewport');
      } else {
        setCodeTabs(files);
        setActiveTabIndex(0);
        setEditorCode(files[0].code);
        setViewSplit('code');
        setMobileTab('code');
      }

      if (isModification) {
        setModificationPrompt('');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Failed to generate game code.');
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsGenerating(false);
  };

  const handleRunEditorCode = () => {
    setError(null);
    const updatedTabs = getSyncedTabs();
    setCodeTabs(updatedTabs);
    const currentIsHtml =
      currentTab?.language === 'html' ||
      currentTab?.language === 'htm' ||
      /<!DOCTYPE html|<html/i.test(editorCode);
    const runnableHtml = currentIsHtml
      ? editorCode
      : updatedTabs.find(
          (t) => t.language === 'html' || t.language === 'htm' || /<!DOCTYPE html|<html/i.test(t.code)
        )?.code || editorCode;
    setActiveViewportCode(runnableHtml);
    setViewportKey((k) => k + 1);
    if (viewSplit === 'code') setViewSplit('split');
    setMobileTab('viewport');
  };

  const handleTabSwitch = (idx: number) => {
    const updatedTabs = getSyncedTabs();
    setCodeTabs(updatedTabs);
    setActiveTabIndex(idx);
    setEditorCode(updatedTabs[idx]?.code || '');
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(editorCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const filename =
      currentTab?.filename || (engineMode === 'webgl' ? 'huskgenix-game.html' : 'HuskgenixUnrealCode.cpp');
    const blob = new Blob([editorCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePopOut = () => {
    const blob = new Blob([viewportSrcDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleSendCurrentToChat = () => {
    if (!onSendToChat) return;
    const syncedTabs = getSyncedTabs();
    const content =
      rawResponseMarkdown ||
      syncedTabs
        .map(
          (tab) =>
            `### ${tab.filename}\n\n\`\`\`${tab.language || (engineMode === 'webgl' ? 'html' : 'cpp')}\n${tab.code}\n\`\`\``
        )
        .join('\n\n');
    onSendToChat(`Creative Studio · Game Builder: ${prompt.slice(0, 32)}`, content);
    onClose();
  };

  const showSidebarOnMobile = mobileTab === 'setup';
  const showViewportOnMobile = engineMode === 'webgl' && mobileTab === 'viewport';
  const showCodeOnMobile = mobileTab === 'code' || (engineMode === 'ue5-cpp' && mobileTab === 'viewport');

  return (
    <div className="fixed inset-0 z-50 flex flex-col h-[100dvh] bg-[#09090B] text-[#F5F5F7] select-none overflow-hidden">
      {/* Top Studio Header */}
      <header className="h-14 px-2.5 sm:px-4 bg-[#0D0D10] border-b border-[#292930] flex items-center justify-between gap-2 sm:gap-4 shrink-0">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <HuskyLogo size={26} />
          <span className="font-bold text-xs sm:text-sm tracking-tight text-[#F5F5F7] truncate">
            Creative Studio · Game Builder
          </span>
        </div>

        {/* Engine Mode Switcher (Desktop) */}
        <div className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#292930]">
          <button
            type="button"
            onClick={() => {
              setEngineMode('webgl');
              if (viewSplit === 'code') setViewSplit('split');
            }}
            className={`px-3 py-1 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'webgl'
                ? 'husk-btn-primary'
                : 'font-medium text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            3D WebGL Engine
          </button>
          <button
            type="button"
            onClick={() => {
              setEngineMode('ue5-cpp');
              setViewSplit('code');
              if (mobileTab === 'viewport') setMobileTab('code');
            }}
            className={`px-3 py-1 rounded-lg text-xs transition-colors whitespace-nowrap shrink-0 ${
              engineMode === 'ue5-cpp'
                ? 'husk-btn-primary'
                : 'font-medium text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            Unreal Engine 5 C++
          </button>
        </div>

        {/* View Split & Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {engineMode === 'webgl' && (
            <div className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#09090B] border border-[#292930]">
              <button
                type="button"
                onClick={() => setViewSplit('split')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewSplit === 'split'
                    ? 'bg-[#438BFF]/15 border border-[#438BFF]/40 text-[#62D9FF]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Split Viewport and Code"
              >
                <Columns className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>
              <button
                type="button"
                onClick={() => setViewSplit('viewport')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewSplit === 'viewport'
                    ? 'bg-[#438BFF]/15 border border-[#438BFF]/40 text-[#62D9FF]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="3D Viewport Only"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Viewport</span>
              </button>
              <button
                type="button"
                onClick={() => setViewSplit('code')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  viewSplit === 'code'
                    ? 'bg-[#438BFF]/15 border border-[#438BFF]/40 text-[#62D9FF]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
                title="Code Editor Only"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Code</span>
              </button>
            </div>
          )}

          {onSendToChat && (
            <button
              type="button"
              onClick={handleSendCurrentToChat}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs font-medium text-[#F5F5F7] whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 text-[#62D9FF]" />
              <span className="hidden md:inline">Save to Chat</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs font-medium text-[#D4D4D8] hover:text-[#F5F5F7] whitespace-nowrap shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Tab Bar (< lg) — prevents stacked scroll collapse */}
      {!isFullscreen && (
        <div className="lg:hidden flex items-center gap-1.5 px-3 py-2 bg-[#0D0D10] border-b border-[#292930] shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('setup')}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs whitespace-nowrap transition-colors ${
              mobileTab === 'setup'
                ? 'husk-btn-primary'
                : 'font-medium bg-[#09090B] text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            Engine Setup
          </button>
          {engineMode === 'webgl' && (
            <button
              type="button"
              onClick={() => setMobileTab('viewport')}
              className={`flex-1 py-1.5 px-2 rounded-xl text-xs whitespace-nowrap transition-colors ${
                mobileTab === 'viewport'
                  ? 'husk-btn-primary'
                  : 'font-medium bg-[#09090B] text-[#A1A1AA] hover:text-[#F5F5F7]'
              }`}
            >
              3D Viewport
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileTab('code')}
            className={`flex-1 py-1.5 px-2 rounded-xl text-xs whitespace-nowrap transition-colors ${
              mobileTab === 'code'
                ? 'husk-btn-primary'
                : 'font-medium bg-[#09090B] text-[#A1A1AA] hover:text-[#F5F5F7]'
            }`}
          >
            Code IDE
          </button>
        </div>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Outliner / Engine Configuration Panel */}
        {!isFullscreen && (
          <aside
            className={`${
              showSidebarOnMobile ? 'flex flex-1 min-h-0' : 'hidden'
            } lg:flex lg:flex-none w-full lg:w-80 xl:w-88 bg-[#0D0D10] lg:border-r border-[#292930] flex-col overflow-y-auto overscroll-contain shrink-0`}
          >
            <div className="p-4 space-y-5">
              {/* Mobile Engine Mode Switch */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#09090B] border border-[#292930] md:hidden">
                <button
                  type="button"
                  onClick={() => setEngineMode('webgl')}
                  className={`py-1.5 rounded-lg text-xs ${
                    engineMode === 'webgl' ? 'husk-btn-primary' : 'font-medium text-[#A1A1AA]'
                  }`}
                >
                  3D WebGL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEngineMode('ue5-cpp');
                    setViewSplit('code');
                  }}
                  className={`py-1.5 rounded-lg text-xs ${
                    engineMode === 'ue5-cpp' ? 'husk-btn-primary' : 'font-medium text-[#A1A1AA]'
                  }`}
                >
                  UE5 C++
                </button>
              </div>

              {/* Game Prompt */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="gs-prompt" className="text-xs font-semibold text-[#F5F5F7] flex items-center gap-1.5">
                    <Gamepad2 className="w-3.5 h-3.5 text-[#62D9FF]" />
                    <span>Game Prompt</span>
                  </label>
                  <span className="text-[11px] text-[#62D9FF] font-mono">
                    {engineMode === 'webgl' ? 'Live 3D HTML5' : 'UE5 .h / .cpp'}
                  </span>
                </div>
                <textarea
                  id="gs-prompt"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe mechanics, world setting, physics, enemies, vehicles, lighting..."
                  className="w-full bg-[#1C1C22] text-xs text-[#F5F5F7] placeholder-[#A1A1AA]/60 p-3 rounded-xl border border-[#292930] focus:border-[#438BFF] outline-none resize-none leading-relaxed select-text transition-colors"
                />

                {error && (
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex gap-2">
                  {isGenerating ? (
                    <button
                      type="button"
                      onClick={handleStop}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop Build</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleGenerate(false)}
                      disabled={!prompt.trim()}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl husk-btn-primary text-xs whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Build Game</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Starter Blueprint Presets */}
              <div className="space-y-2 pt-3 border-t border-[#292930]">
                <div className="text-xs font-semibold text-[#D4D4D8]">Starter Templates</div>
                <div className="grid grid-cols-1 gap-1.5">
                  {GENRE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                        prompt === preset.prompt
                          ? 'bg-[#438BFF]/12 border-[#438BFF]/50 text-[#F5F5F7]'
                          : 'bg-[#18181D] border-[#292930] text-[#A1A1AA] hover:border-[#438BFF]/40 hover:text-[#F5F5F7]'
                      }`}
                    >
                      <span className="truncate font-medium">{preset.label}</span>
                      <span className="text-[11px] text-[#62D9FF] font-mono shrink-0 ml-2">
                        {preset.badge || (preset.mode === 'webgl' ? '3D' : 'C++')}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* World & Rendering Pipeline Controls */}
              <div className="space-y-3 pt-3 border-t border-[#292930]">
                <div className="text-xs font-semibold text-[#D4D4D8] flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#62D9FF]" />
                  <span>Rendering &amp; Engine Settings</span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#A1A1AA] flex items-center gap-1.5">
                    <Sun className="w-3 h-3 text-[#62D9FF]" />
                    <span>Lighting Atmosphere</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['lumen-sunset', 'Lumen Sunset'],
                        ['neon-night', 'Neon Night'],
                        ['golden-hour', 'Golden Hour'],
                        ['cyber-rain', 'Cyber Rain'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLightingPreset(id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                          lightingPreset === id
                            ? 'bg-[#438BFF]/15 border-[#438BFF]/55 text-[#62D9FF]'
                            : 'bg-[#18181D] border-[#292930] text-[#A1A1AA] hover:text-[#F5F5F7]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] text-[#A1A1AA] flex items-center gap-1.5">
                    <Camera className="w-3 h-3 text-[#62D9FF]" />
                    <span>Camera Rig</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ['third-person', '3rd-Person Chase'],
                        ['first-person', 'First-Person'],
                        ['top-down', 'Top-Down Tactical'],
                        ['flight', '6-DOF Flight'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCameraRig(id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors ${
                          cameraRig === id
                            ? 'bg-[#438BFF]/15 border-[#438BFF]/55 text-[#62D9FF]'
                            : 'bg-[#18181D] border-[#292930] text-[#A1A1AA] hover:text-[#F5F5F7]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] text-[#A1A1AA]">Pipeline Features</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      [
                        ['pbr', 'PBR Materials'],
                        ['shadows', 'Soft Shadows'],
                        ['volumetricFog', 'Horizon Fog'],
                        ['audio', 'Web Audio SFX'],
                        ['hud', 'In-Game HUD'],
                      ] as const
                    ).map(([key, label]) => {
                      const active = features[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setFeatures((f) => ({ ...f, [key]: !f[key] }))}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#438BFF]/12 border-[#438BFF]/45 text-[#62D9FF]'
                              : 'bg-[#18181D] border-[#292930] text-[#A1A1AA]/70 hover:text-[#F5F5F7]'
                          }`}
                        >
                          <span>{label}</span>
                          <span className="font-mono">{active ? 'On' : 'Off'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* Main Center Workspace: Viewport + Code Editor */}
        <div
          className={`${
            showSidebarOnMobile && !isFullscreen ? 'hidden lg:flex' : 'flex'
          } flex-1 flex-col min-w-0 min-h-0 overflow-hidden`}
        >
          <div className="flex-1 flex flex-col xl:flex-row min-h-0 overflow-hidden">
            {/* Playable 3D Viewport */}
            {engineMode === 'webgl' && (viewSplit !== 'code' || isFullscreen) && (
              <section
                className={`${
                  showViewportOnMobile || isFullscreen ? 'flex' : 'hidden lg:flex'
                } flex-col min-w-0 min-h-0 bg-[#09090B] ${
                  viewSplit === 'split' && !isFullscreen
                    ? 'flex-1 border-b xl:border-b-0 xl:border-r border-[#292930]'
                    : 'flex-1'
                }`}
              >
                <div className="min-h-10 py-1 px-2.5 sm:px-3 bg-[#0D0D10] border-b border-[#292930] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 text-xs text-[#D4D4D8] min-w-0">
                    <span className="font-semibold text-[#F5F5F7] whitespace-nowrap">3D Viewport</span>
                    <span className="text-[#292930]">·</span>
                    <span className="text-[11px] text-[#62D9FF] tabular-nums truncate">
                      {isGenerating
                        ? `Building (${(streamChars / 1024).toFixed(1)} KB)...`
                        : 'Ready'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-[#09090B] border border-[#292930]">
                      <button
                        type="button"
                        onClick={() => setDeviceSize('desktop')}
                        className={`p-1 rounded-md transition-colors ${
                          deviceSize === 'desktop' ? 'husk-btn-primary' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                        }`}
                        title="Desktop Viewport"
                      >
                        <Monitor className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeviceSize('mobile')}
                        className={`p-1 rounded-md transition-colors ${
                          deviceSize === 'mobile' ? 'husk-btn-primary' : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                        }`}
                        title="Mobile Viewport"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewportKey((k) => k + 1)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs text-[#F5F5F7] whitespace-nowrap transition-colors"
                      title="Restart 3D Viewport"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#62D9FF]" />
                      <span>Restart</span>
                    </button>

                    <button
                      type="button"
                      onClick={handlePopOut}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs text-[#F5F5F7] whitespace-nowrap transition-colors"
                      title="Open Game in New Tab"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#62D9FF]" />
                      <span className="hidden sm:inline">Open Tab</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsFullscreen(!isFullscreen)}
                      className="p-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-[#F5F5F7] transition-colors"
                      title={isFullscreen ? 'Exit Fullscreen' : 'Expand Viewport'}
                    >
                      {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="flex-1 relative flex items-center justify-center bg-[#09090B] overflow-hidden p-2 min-h-0">
                  {isGenerating && (
                    <div className="absolute inset-0 z-20 bg-[#09090B]/92 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-4 text-center">
                      <HuskLoadingAnimation size="lg" label="Engineering 3D game world..." />
                      <div className="text-xs text-[#A1A1AA] tabular-nums">
                        Building Three.js scene, lighting, physics, and HUD
                        {streamChars > 0 ? ` · ${(streamChars / 1024).toFixed(1)} KB streamed` : ''}
                      </div>
                    </div>
                  )}

                  <div
                    className={`h-full bg-black rounded-2xl overflow-hidden border border-[#292930] shadow-2xl ${
                      deviceSize === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
                    }`}
                  >
                    <iframe
                      key={viewportKey}
                      title="Creative Studio · Game Builder 3D Viewport"
                      srcDoc={viewportSrcDoc}
                      sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-pointer-lock allow-popups allow-downloads"
                      className="w-full h-full border-none block"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Code IDE Panel */}
            {!isFullscreen && (viewSplit !== 'viewport' || engineMode === 'ue5-cpp') && (
              <section
                className={`${
                  showCodeOnMobile ? 'flex' : 'hidden lg:flex'
                } flex-1 flex-col min-w-0 min-h-0 bg-[#111114] overflow-hidden`}
              >
                <div className="min-h-10 py-1 px-2.5 sm:px-3 bg-[#0D0D10] border-b border-[#292930] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-1 min-w-0 overflow-x-auto overscroll-contain">
                    {codeTabs.map((tab, idx) => (
                      <button
                        key={`${tab.filename}-${idx}`}
                        type="button"
                        onClick={() => handleTabSwitch(idx)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                          idx === activeTabIndex
                            ? 'bg-[#438BFF]/15 text-[#62D9FF] border border-[#438BFF]/45 font-semibold'
                            : 'text-[#A1A1AA] hover:text-[#F5F5F7] hover:bg-[#18181D]'
                        }`}
                      >
                        {tab.filename}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#A1A1AA] mr-1">
                      {lineCount} lines
                    </span>

                    {engineMode === 'webgl' && (
                      <button
                        type="button"
                        onClick={handleRunEditorCode}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg husk-btn-primary text-xs whitespace-nowrap shrink-0"
                        title="Apply edited code to 3D Viewport"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Run Code</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs text-[#F5F5F7] whitespace-nowrap shrink-0 transition-colors"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-[#62D9FF]" /> : <Copy className="w-3.5 h-3.5 text-[#62D9FF]" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-[#292930] text-xs text-[#F5F5F7] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#62D9FF]" />
                      <span className="hidden sm:inline">Save File</span>
                    </button>
                  </div>
                </div>

                <div className="relative flex-1 min-h-0 flex flex-col">
                  {isGenerating && engineMode === 'ue5-cpp' && (
                    <div className="px-4 py-2 bg-[#0D0D10] border-b border-[#292930] flex items-center gap-2 text-xs text-[#62D9FF] shrink-0">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span className="tabular-nums">
                        Generating Unreal Engine 5 C++ modules
                        {streamChars > 0 ? ` · ${(streamChars / 1024).toFixed(1)} KB streamed` : '...'}
                      </span>
                    </div>
                  )}

                  <textarea
                    value={editorCode}
                    onChange={(e) => setEditorCode(e.target.value)}
                    spellCheck={false}
                    className="flex-1 w-full bg-[#111114] text-[#F5F5F7] font-mono text-xs leading-relaxed p-4 outline-none resize-none select-text overscroll-contain"
                    aria-label="Game source code editor"
                  />
                </div>
              </section>
            )}
          </div>

          {/* Iterative AI Modification Bar */}
          {!isFullscreen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleGenerate(true);
              }}
              className="p-2.5 sm:p-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-[#0D0D10] border-t border-[#292930] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={modificationPrompt}
                onChange={(e) => setModificationPrompt(e.target.value)}
                disabled={isGenerating}
                placeholder={
                  engineMode === 'webgl'
                    ? 'Iterate on your game: e.g. "Add AI police chase cars, jump ramps, and rain particles"'
                    : 'Extend UE5 C++: e.g. "Add a Network Replicated Weapon Component with Niagara muzzle VFX"'
                }
                className="flex-1 min-w-0 bg-[#1C1C22] text-xs text-[#F5F5F7] placeholder-[#A1A1AA]/60 px-3 sm:px-3.5 py-2.5 rounded-xl border border-[#292930] focus:border-[#438BFF] outline-none select-text transition-colors"
              />
              <button
                type="submit"
                disabled={isGenerating || !modificationPrompt.trim()}
                className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl husk-btn-primary text-xs whitespace-nowrap shrink-0"
              >
                {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Apply AI Edit</span>
                <span className="sm:hidden">Apply</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
