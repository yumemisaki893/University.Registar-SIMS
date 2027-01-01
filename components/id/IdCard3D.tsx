"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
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

  // Re-enabling Auto-rotate resumes spinning even after a manual drag flipped the latch.
  useEffect(() => {
    if (autoRotate) interacted.current = false;
  }, [autoRotate]);

  // Auto-rotate spins freely; otherwise ease toward the flipped/unflipped angle.
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    if (autoRotate && !interacted.current) {
      g.rotation.y += delta * 0.5;
      return;
    }
    const target = flipped ? Math.PI : 0;
    const current = ((g.rotation.y % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const normalizedTarget = ((target % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let diff = normalizedTarget - current;
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    g.rotation.y += diff * Math.min(1, delta * 6);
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

/** Pulls the camera back so portrait (tall) cards fit the frame like landscape ones. */
function FitCamera({ aspect }: { aspect: number }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const fov = (35 * Math.PI) / 180;
    const cardH = 3.2 * aspect;
    const fitH = cardH / 2 / Math.tan(fov / 2);
    const fitW = 3.2 / 2 / Math.tan(fov / 2) / Math.max(0.5, size.width / Math.max(1, size.height));
    const dist = Math.max(6, Math.max(fitH, fitW) * 1.3);
    camera.position.set(0, 0, dist);
    camera.updateProjectionMatrix();
  }, [aspect, camera, size.width, size.height]);
  return null;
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
        {/* Studio lighting (plain lights only). drei's <Environment> portal
            mode goes through fiber's createPortal/Gate, whose conditional
            React.use() trips React 19's conditional-use-of-use warning. */}
        <FitCamera aspect={props.geometry.heightPx / Math.max(1, props.geometry.widthPx)} />
        <ambientLight intensity={0.4} />
        <directionalLight position={[4, 6, 6]} intensity={1.6} />
        <directionalLight position={[-6, 2, 4]} intensity={0.7} />
        <directionalLight position={[0, 3, -6]} intensity={0.9} />
        <pointLight position={[0, -4, 4]} intensity={0.4} />
        <CardMesh {...props} />
        <ContactShadows position={[0, (-3.2 * (props.geometry.heightPx / Math.max(1, props.geometry.widthPx))) / 2 - 0.3, 0]} opacity={0.35} blur={2.5} far={3} />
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
