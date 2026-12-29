"use client";

import { forwardRef, Suspense, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { CardGeometry } from "@/lib/id/types";

export type IdCard3DHandle = { snapshot: () => Promise<Blob | null> };

type Props = {
  frontCanvas: HTMLCanvasElement | null;
  backCanvas: HTMLCanvasElement | null;
  geometry: CardGeometry;
  autoRotate: boolean;
  flipped: boolean;
  onFlipRequest: () => void;
};

/** Rounded-rectangle shape centered at origin, in world units (width = 3.2). */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function useCanvasTexture(canvas: HTMLCanvasElement | null, w: number, h: number) {
  const texture = useMemo<THREE.Texture | null>(() => {
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // ShapeGeometry UVs equal XY positions: normalize via repeat/offset.
    tex.repeat.set(1 / w, 1 / h);
    tex.offset.set(0.5, 0.5);
    tex.needsUpdate = true;
    return tex;
  }, [canvas, w, h]);
  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);
  return texture;
}

function CardMesh({ frontCanvas, backCanvas, geometry, autoRotate, flipped, onFlipRequest }: Props) {
  const group = useRef<THREE.Group>(null);
  const interacted = useRef(false);
  const aspect = geometry.heightPx / Math.max(1, geometry.widthPx);
  const W = 3.2;
  const H = 3.2 * aspect;
  const R = (geometry.cornerRadiusPx / Math.max(1, geometry.widthPx)) * W;

  const frontTex = useCanvasTexture(frontCanvas, W, H);
  const backTex = useCanvasTexture(backCanvas, W, H);

  const { shape, extrude } = useMemo(() => {
    const shape = roundedRectShape(W, H, R);
    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: geometry.thicknessUnits,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 3,
      curveSegments: 24,
    });
    extrude.center();
    return { shape, extrude };
  }, [W, H, R, geometry.thicknessUnits]);

  useEffect(() => {
    return () => {
      extrude.dispose();
      shape.getPoints(); // no-op keep
    };
  }, [extrude, shape]);

  // Flip easing + optional slow auto-rotate until first interaction.
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const target = flipped ? Math.PI : 0;
    const current = ((g.rotation.y % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const normalizedTarget = ((target % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let diff = normalizedTarget - current;
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    g.rotation.y += diff * Math.min(1, delta * 6);
    if (autoRotate && !interacted.current && Math.abs(diff) < 0.01) {
      g.rotation.y += delta * 0.35;
    }
    void current;
  });

  const onPointerDown = () => {
    interacted.current = true;
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onFlipRequest();
  };

  const edgeColor = useMemo(() => new THREE.Color("#2b2b30"), []);

  if (!frontCanvas && !backCanvas) {
    return (
      <mesh ref={group} onPointerDown={onPointerDown} onClick={onClick}>
        <boxGeometry args={[W, H, 0.06]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.6} metalness={0} />
      </mesh>
    );
  }

  return (
    <group ref={group} onPointerDown={onPointerDown} onClick={onClick}>
      {/* Card body / edges */}
      <mesh geometry={extrude}>
        <meshStandardMaterial color={edgeColor} roughness={0.45} metalness={0.05} />
      </mesh>
      {/* Front face */}
      {frontTex && (
        <mesh position={[0, 0, geometry.thicknessUnits / 2 + 0.006]}>
          <shapeGeometry args={[shape, 24]} />
          <meshPhysicalMaterial
            map={frontTex}
            clearcoat={1}
            clearcoatRoughness={0.15}
            roughness={0.35}
            metalness={0}
          />
        </mesh>
      )}
      {/* Back face (mirrored so text reads correctly when flipped) */}
      {backTex && (
        <mesh position={[0, 0, -geometry.thicknessUnits / 2 - 0.006]} rotation={[0, Math.PI, 0]}>
          <shapeGeometry args={[shape, 24]} />
          <meshPhysicalMaterial
            map={backTex}
            clearcoat={1}
            clearcoatRoughness={0.15}
            roughness={0.35}
            metalness={0}
          />
        </mesh>
      )}
    </group>
  );
}

export const IdCard3D = forwardRef<IdCard3DHandle, Props>(function IdCard3D(props, ref) {
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);

  useImperativeHandle(ref, () => ({
    async snapshot(): Promise<Blob | null> {
      const gl = glRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!gl || !scene || !camera) return null;
      gl.render(scene, camera);
      return new Promise((resolve) => gl.domElement.toBlob((b) => resolve(b), "image/png"));
    },
  }));

  return (
    <div ref={canvasWrapRef} className="h-[420px] w-full touch-none">
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        camera={{ position: [0, 0, 6], fov: 35 }}
        onCreated={({ gl, scene, camera }) => {
          glRef.current = gl;
          sceneRef.current = scene;
          cameraRef.current = camera;
        }}
      >
        <Suspense fallback={null}>
          <Environment resolution={256}>
            <group rotation={[-Math.PI / 3, 0, 0]}>
              <Lightformer form="circle" intensity={4} position={[0, 5, -9]} scale={2} />
              <Lightformer form="rect" intensity={2} position={[-5, 1, -1]} scale={[3, 0.5]} />
              <Lightformer form="rect" intensity={2} position={[5, -1, -1]} scale={[3, 0.5]} />
            </group>
          </Environment>
        </Suspense>
        <ambientLight intensity={0.4} />
        <CardMesh {...props} />
        <ContactShadows position={[0, -1.3, 0]} opacity={0.35} blur={2.5} far={3} />
        <OrbitControls
          makeDefault
          enablePan={false}
          enableZoom
          minPolarAngle={Math.PI / 2 - 0.4}
          maxPolarAngle={Math.PI / 2 + 0.4}
          minAzimuthAngle={-Math.PI / 2}
          maxAzimuthAngle={Math.PI / 2}
        />
      </Canvas>
    </div>
  );
});
