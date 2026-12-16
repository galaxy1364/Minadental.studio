import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Eye, Play, Pause, RotateCcw } from 'lucide-react';
import type { EndoCanalRecord } from '../types/clinic';
import { getToothMorphologySpec } from '../utils/tooth3dData';
import { toPersianDigits } from '../utils/jalali';

export type Endo3DStage = 0 | 1 | 2 | 3 | 4;

const STAGE_META: Array<{ id: Endo3DStage; short: string; label: string; hint: string }> = [
  { id: 0, short: 'پالپ ملتهب', label: 'تشخیص و التهاب پالپ', hint: 'نمایش شاخک‌های پالپ و التهاب کانال‌های ریشه' },
  { id: 1, short: 'حفره دسترسی', label: 'ایجاد حفره دسترسی (Access)', hint: 'نمایش مدخل (Orifice) کانال‌ها درون تاج دندان' },
  { id: 2, short: 'فایلینگ NiTi', label: 'فایلینگ و شکل‌دهی کانال‌ها', hint: 'حرکت فایل روتاری درون انحنای کانال تا طول کارکرد' },
  { id: 3, short: 'شستشو NaOCl', label: 'شستشوی شیمیایی کانال‌ها', hint: 'جریان محلول NaOCl 5.25% در سرتاسر طول کانال' },
  { id: 4, short: 'آبچوریشن GP', label: 'پرکردن نهایی با گوتاپرکا', hint: 'سیل کامل کانال‌ها با گوتاپرکا و سیلر بیوسرامیک' },
];

function isSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software Rasterizer/i.test(rendererStr);
  } catch {
    return false;
  }
}

function buildTaperedRootGeometry(
  points: Array<[number, number, number]>,
  baseRadius: number,
  apexRadius: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const tubularSegments = 28;
  const radialSegments = 16;
  const geom = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    // Smooth biological taper with subtle apical narrowing
    const radius = baseRadius * (1 - Math.pow(t, 0.85)) + apexRadius * Math.pow(t, 0.85);
    curve.getPointAt(t, center);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegments; j++) {
      const idx = i * (radialSegments + 1) + j;
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      vertex.x = center.x + radius * (cos * N.x + sin * B.x);
      vertex.y = center.y + radius * (cos * N.y + sin * B.y);
      vertex.z = center.z + radius * (cos * N.z + sin * B.z);
      pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

interface ToothEndo3DViewerProps {
  toothPalmer: string;
  canals?: EndoCanalRecord[];
}

export const ToothEndo3DViewer: React.FC<ToothEndo3DViewerProps> = ({
  toothPalmer,
  canals,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const spec = useMemo(() => getToothMorphologySpec(toothPalmer, canals), [toothPalmer, canals]);

  const [stage, setStage] = useState<Endo3DStage>(2);
  const [enamelOpacity, setEnamelOpacity] = useState(0.32);
  const [activeCanalIdx, setActiveCanalIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [hudOpen, setHudOpen] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);

  const stateRef = useRef({ stage, enamelOpacity, activeCanalIdx, playing });
  useEffect(() => {
    stateRef.current = { stage, enamelOpacity, activeCanalIdx, playing };
  }, [stage, enamelOpacity, activeCanalIdx, playing]);

  const resetCameraFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (activeCanalIdx >= spec.canals.length) {
      setActiveCanalIdx(0);
    }
  }, [spec.canals.length, activeCanalIdx]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setWebglFailed(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const glCtx = renderer.getContext();
    const softGl = isSoftwareWebGL(glCtx);
    const width = Math.max(240, host.clientWidth || 360);
    const height = Math.max(220, host.clientHeight || 300);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, softGl ? 1.25 : 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    host.replaceChildren();
    host.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d1a');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 40);
    const initialCamY = spec.isUpper ? -0.45 : -0.45;
    camera.position.set(2.35, initialCamY + 0.55, 3.05);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.9;
    controls.maxDistance = 7.2;
    controls.target.set(0, -0.42, 0);
    controls.update();

    resetCameraFnRef.current = () => {
      camera.position.set(2.35, initialCamY + 0.55, 3.05);
      controls.target.set(0, -0.42, 0);
      controls.update();
    };

    // Lighting rig (balanced key / fill / rim)
    const hemi = new THREE.HemisphereLight('#dbeafe', '#1e293b', 0.55);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight('#fffaf0', 1.45);
    keyLight.position.set(3.5, 4.5, 4.2);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#7dd3fc', 0.65);
    fillLight.position.set(-4.0, 1.5, 2.5);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#c084fc', 0.75);
    rimLight.position.set(0.2, -3.5, -4.0);
    scene.add(rimLight);

    const toothRoot = new THREE.Group();
    if (spec.isUpper) {
      // Invert Y so upper tooth roots extend upward or flip orientation visually cleanly
      toothRoot.rotation.z = Math.PI;
      toothRoot.position.y = -0.8;
    }
    scene.add(toothRoot);

    // 1. Crown Enamel + Cusps (translucent for clear internal canal visualization)
    const enamelMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f8fafc'),
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: stateRef.current.enamelOpacity,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const crownGroup = new THREE.Group();
    const crownBaseGeom = new THREE.SphereGeometry(0.54, 28, 22);
    crownBaseGeom.scale(spec.crownWidth, spec.crownHeight * 0.78, spec.crownDepth);
    const crownBaseMesh = new THREE.Mesh(crownBaseGeom, enamelMat);
    crownBaseMesh.position.set(0, 0.48, 0);
    crownGroup.add(crownBaseMesh);

    spec.cusps.forEach((cusp) => {
      const cuspGeom = new THREE.SphereGeometry(cusp.radius, 20, 16);
      cuspGeom.scale(1, 0.9 + Math.max(-0.25, cusp.height), 1);
      const cuspMesh = new THREE.Mesh(cuspGeom, enamelMat);
      cuspMesh.position.set(cusp.x, 0.72 + cusp.height * 0.52, cusp.z);
      crownGroup.add(cuspMesh);
    });
    toothRoot.add(crownGroup);

    // 2. Cementum / Dentin Roots
    const rootMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f1e2c5'),
      roughness: 0.35,
      metalness: 0.0,
      clearcoat: 0.25,
      transparent: true,
      opacity: Math.min(0.68, stateRef.current.enamelOpacity + 0.18),
      depthWrite: false,
    });

    spec.roots.forEach((rootDef) => {
      const rGeom = buildTaperedRootGeometry(
        rootDef.points,
        rootDef.baseRadius,
        rootDef.apexRadius
      );
      const rMesh = new THREE.Mesh(rGeom, rootMat);
      toothRoot.add(rMesh);
    });

    // 3. Pulp Chamber & Pulp Horns
    const pulpChamberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f43f5e'),
      emissive: new THREE.Color('#9f1239'),
      emissiveIntensity: 0.45,
      roughness: 0.3,
      transparent: true,
      opacity: 0.9,
    });

    const chamberGeom = new THREE.SphereGeometry(1, 22, 18);
    chamberGeom.scale(
      spec.pulpChamberRadiusX,
      spec.pulpChamberHeight * 0.55,
      spec.pulpChamberRadiusZ
    );
    const chamberMesh = new THREE.Mesh(chamberGeom, pulpChamberMat);
    chamberMesh.position.set(0, spec.pulpChamberCenterY, 0);
    toothRoot.add(chamberMesh);

    spec.pulpHorns.forEach(([hx, hy, hz]) => {
      const hornGeom = new THREE.ConeGeometry(0.065, 0.34, 12);
      const hornMesh = new THREE.Mesh(hornGeom, pulpChamberMat);
      hornMesh.position.set(hx, hy, hz);
      toothRoot.add(hornMesh);
    });

    // Access cavity disc highlight (visible in stages >= 1)
    const accessMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const accessMesh = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.28, 28), accessMat);
    accessMesh.rotation.x = Math.PI / 2;
    accessMesh.position.set(0, spec.pulpChamberCenterY + 0.46, 0);
    toothRoot.add(accessMesh);

    // 4. Curved Root Canals + Endodontic File Mesh
    const canalCurves: THREE.CatmullRomCurve3[] = [];
    const canalMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];
    const irrigateDroplets: THREE.Mesh[] = [];
    const dropletGeom = new THREE.SphereGeometry(0.032, 10, 8);
    const dropletMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#22d3ee'),
      transparent: true,
      opacity: 0.95,
    });

    spec.canals.forEach((canal) => {
      const curve = new THREE.CatmullRomCurve3(
        canal.points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
      );
      canalCurves.push(curve);
      const cGeom = buildTaperedRootGeometry(
        canal.points,
        canal.radiusTop,
        canal.radiusBottom
      );
      const cMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#fb7185'),
        emissive: new THREE.Color('#be123c'),
        emissiveIntensity: 0.5,
        roughness: 0.25,
      });
      const cMesh = new THREE.Mesh(cGeom, cMat);
      toothRoot.add(cMesh);
      canalMeshes.push({ mesh: cMesh, mat: cMat });

      const drop = new THREE.Mesh(dropletGeom, dropletMat);
      drop.visible = false;
      toothRoot.add(drop);
      irrigateDroplets.push(drop);
    });

    // Endodontic NiTi Rotary File Group
    const fileGroup = new THREE.Group();
    const shaftGeom = new THREE.CylinderGeometry(0.014, 0.042, 0.72, 12);
    const shaftMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2e8f0'),
      metalness: 0.92,
      roughness: 0.15,
    });
    const shaftMesh = new THREE.Mesh(shaftGeom, shaftMat);
    shaftMesh.position.y = 0.36;
    fileGroup.add(shaftMesh);

    const stopGeom = new THREE.CylinderGeometry(0.075, 0.075, 0.045, 16);
    const stopMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8b5cf6'),
      roughness: 0.3,
    });
    const stopMesh = new THREE.Mesh(stopGeom, stopMat);
    stopMesh.position.y = 0.72;
    fileGroup.add(stopMesh);
    fileGroup.visible = false;
    toothRoot.add(fileGroup);

    // Animation loop (strictly throttled/gated and zero per-frame allocations)
    const upVec = new THREE.Vector3(0, 1, 0);
    const filePt = new THREE.Vector3();
    const fileTan = new THREE.Vector3();
    const dropPt = new THREE.Vector3();

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let disposed = false;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      if (document.visibilityState === 'hidden') return;

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const cur = stateRef.current;
      if (cur.playing) {
        elapsed += dt;
      }

      // Live opacity update without re-creating geometry
      enamelMat.opacity = cur.enamelOpacity;
      rootMat.opacity = Math.min(0.75, cur.enamelOpacity + 0.16);

      // Update pulp / canals / endo stage visuals
      const pulse = 0.45 + 0.35 * Math.sin(elapsed * 3.4);
      accessMat.opacity = cur.stage >= 1 ? 0.85 : 0;

      if (cur.stage === 0) {
        pulpChamberMat.color.setHex(0xf43f5e);
        pulpChamberMat.emissive.setHex(0xbe123c);
        pulpChamberMat.emissiveIntensity = 0.4 + pulse * 0.55;
      } else if (cur.stage === 1) {
        pulpChamberMat.color.setHex(0xfb923c);
        pulpChamberMat.emissive.setHex(0xc2410c);
        pulpChamberMat.emissiveIntensity = 0.35;
      } else if (cur.stage === 2) {
        pulpChamberMat.color.setHex(0x94a3b8);
        pulpChamberMat.emissive.setHex(0x334155);
        pulpChamberMat.emissiveIntensity = 0.2;
      } else if (cur.stage === 3) {
        pulpChamberMat.color.setHex(0x06b6d4);
        pulpChamberMat.emissive.setHex(0x0e7490);
        pulpChamberMat.emissiveIntensity = 0.4 + pulse * 0.4;
      } else {
        // Obturation (Gutta-Percha coral pink)
        pulpChamberMat.color.setHex(0xf472b6);
        pulpChamberMat.emissive.setHex(0xbe185d);
        pulpChamberMat.emissiveIntensity = 0.25;
      }

      canalMeshes.forEach(({ mat }, idx) => {
        const isSelected = idx === cur.activeCanalIdx;
        if (cur.stage === 0) {
          mat.color.setHex(isSelected ? 0xff4d6d : 0xf43f5e);
          mat.emissive.setHex(0x9f1239);
          mat.emissiveIntensity = isSelected ? 0.55 + pulse * 0.5 : 0.35;
        } else if (cur.stage === 1) {
          mat.color.setHex(isSelected ? 0xfbbf24 : 0xfb923c);
          mat.emissive.setHex(0x92400e);
          mat.emissiveIntensity = isSelected ? 0.65 : 0.25;
        } else if (cur.stage === 2) {
          mat.color.setHex(isSelected ? 0xa78bfa : 0x64748b);
          mat.emissive.setHex(isSelected ? 0x5b21b6 : 0x1e293b);
          mat.emissiveIntensity = isSelected ? 0.65 : 0.2;
        } else if (cur.stage === 3) {
          mat.color.setHex(0x22d3ee);
          mat.emissive.setHex(0x0891b2);
          mat.emissiveIntensity = isSelected ? 0.75 : 0.4;
        } else {
          mat.color.setHex(0xfb7185); // Classic Gutta-Percha pink-salmon
          mat.emissive.setHex(0xdb2777);
          mat.emissiveIntensity = isSelected ? 0.45 : 0.25;
        }
      });

      // Stage 2: Reciprocating NiTi file animating down active canal
      const activeCurve = canalCurves[cur.activeCanalIdx] || canalCurves[0];
      if (cur.stage === 2 && activeCurve) {
        fileGroup.visible = true;
        const t = 0.12 + 0.82 * (0.5 + 0.5 * Math.sin(elapsed * 2.1));
        activeCurve.getPointAt(t, filePt);
        activeCurve.getTangentAt(t, fileTan);
        fileGroup.position.copy(filePt);
        fileGroup.quaternion.setFromUnitVectors(upVec, fileTan.clone().negate().normalize());
        fileGroup.rotateY(elapsed * 8.5);
      } else {
        fileGroup.visible = false;
      }

      // Stage 3: Irrigation fluid flow droplets down each canal
      irrigateDroplets.forEach((drop, idx) => {
        const cv = canalCurves[idx];
        if (cur.stage === 3 && cv) {
          drop.visible = true;
          const phase = ((elapsed * 0.65 + idx * 0.24) % 1 + 1) % 1;
          cv.getPointAt(phase, dropPt);
          drop.position.copy(dropPt);
        } else {
          drop.visible = false;
        }
      });

      if (cur.playing) {
        toothRoot.rotation.y = Math.sin(elapsed * 0.45) * 0.25;
      }

      controls.update();
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    const resizeObs =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!host || disposed) return;
            const w = Math.max(240, host.clientWidth || 360);
            const h = Math.max(220, host.clientHeight || 300);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          })
        : null;
    resizeObs?.observe(host);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      envTarget.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
      renderer.dispose();
      host.replaceChildren();
    };
  }, [spec]);

  const activeStageMeta = STAGE_META.find((s) => s.id === stage) || STAGE_META[0];
  const activeCanal = spec.canals[activeCanalIdx] || spec.canals[0];

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 text-white shadow-sm">
      {/* Header Strip */}
      <div className="px-3 py-2 bg-slate-900/95 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11.5px] font-black text-white truncate">
            نمای سه‌بعدی آناتومی و اندودنتیکس · {spec.nameFa}
          </p>
          <p className="text-[10px] font-bold text-slate-400">
            {toPersianDigits(spec.canals.length)} کانال · {toPersianDigits(spec.cusps.length)} کاسپ و برجستگی تاج
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-black inline-flex items-center gap-1"
            title={playing ? 'توقف انیمیشن' : 'پخش انیمیشن'}
          >
            {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{playing ? 'توقف' : 'پخش'}</span>
          </button>
          <button
            type="button"
            onClick={() => resetCameraFnRef.current?.()}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15"
            title="ریست دوربین"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setHudOpen((o) => !o)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15"
            title="جمع/باز کردن کنترل‌ها"
          >
            {hudOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Isolated 3D WebGL Viewport (NO backdrop-filter over canvas) */}
      <div className="relative w-full h-72 sm:h-80 bg-slate-950">
        {!webglFailed ? (
          <div ref={hostRef} className="w-full h-full touch-none" />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2 bg-slate-900">
            <svg viewBox="0 0 180 220" className="w-36 h-44">
              <path
                d="M45,35 C45,15 135,15 135,35 C142,75 135,95 125,115 L112,200 C108,210 98,208 95,180 L90,130 L85,180 C82,208 72,210 68,200 L55,115 C45,95 38,75 45,35 Z"
                fill="#1e293b"
                stroke="#cbd5e1"
                strokeWidth="3"
              />
              <ellipse cx="90" cy="82" rx="22" ry="18" fill="#fb7185" />
              <path d="M78,92 Q74,145 73,195" stroke="#a78bfa" strokeWidth="4" fill="none" />
              <path d="M102,92 Q106,145 107,195" stroke="#fb7185" strokeWidth="4" fill="none" />
            </svg>
            <p className="text-[11px] font-bold text-slate-300">
              نمایشگر مقطعی جایگزین (WebGL در این مرورگر در دسترس نیست)
            </p>
          </div>
        )}

        {/* Active Canal Floating Readout */}
        {activeCanal && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 rounded-xl bg-slate-900/90 border border-white/15 px-2.5 py-1.5 text-[10px] font-bold text-slate-200">
            <p className="font-black text-purple-300">{activeCanal.label}</p>
            <p className="text-[9.5px] text-slate-400">{activeStageMeta.hint}</p>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Drawer */}
      {hudOpen && (
        <div className="p-3 bg-slate-900 border-t border-white/10 space-y-2.5">
          {/* Endo 5 Stages */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar ios-momentum-scroll pb-0.5">
            {STAGE_META.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStage(st.id)}
                className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-black whitespace-nowrap shrink-0 border transition ${
                  stage === st.id
                    ? 'bg-purple-600 text-white border-purple-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {toPersianDigits(st.id + 1)}. {st.short}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
            {/* Canal Selector */}
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[10px] font-bold text-slate-400 ml-1">کانال فعال:</span>
              {spec.canals.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCanalIdx(idx)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black transition ${
                    activeCanalIdx === idx
                      ? 'bg-sky-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {c.id}
                </button>
              ))}
            </div>

            {/* X-Ray Enamel Opacity Slider */}
            <div className="flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="text-[10px] font-bold text-slate-300 whitespace-nowrap">
                شفافیت مینا:
              </span>
              <input
                type="range"
                min={0.12}
                max={0.88}
                step={0.04}
                value={enamelOpacity}
                onChange={(e) => setEnamelOpacity(parseFloat(e.target.value))}
                className="flex-1 min-w-0 accent-purple-500"
              />
            </div>
          </div>

          {/* Real Cusp Anatomy Chips */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[9.5px] font-bold text-slate-300 pt-0.5">
            <span className="text-slate-400 shrink-0">کاسپ‌ها:</span>
            {spec.cusps.map((cusp) => (
              <span
                key={cusp.nameEn}
                className="px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 whitespace-nowrap shrink-0"
              >
                {cusp.nameFa}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
