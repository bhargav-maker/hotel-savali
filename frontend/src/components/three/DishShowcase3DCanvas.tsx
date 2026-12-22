import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { WebGLSafeBoundary } from './WebGLSafeBoundary';

export type ProceduralDishKind = 'paneer' | 'biryani' | 'shev' | 'tandoori';

function OptionalDishGlb({ url }: { url: string }) {
  const gltf = useGLTF(url);
  return <primitive object={gltf.scene} scale={1.15} position={[0, -0.25, 0]} />;
}

function ProceduralDishMesh({ kind }: { kind: ProceduralDishKind }) {
  return (
    <group position={[0, -0.1, 0]}>
      {/* Plate */}
      <mesh receiveShadow>
        <cylinderGeometry args={[1.45, 1.25, 0.14, 40]} />
        <meshStandardMaterial color="#f5f0e6" roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[1.32, 1.32, 0.04, 40]} />
        <meshStandardMaterial color="#fffaf2" roughness={0.35} />
      </mesh>

      {kind === 'paneer' && (
        <group position={[0, 0.2, 0]}>
          <mesh>
            <cylinderGeometry args={[0.92, 0.85, 0.22, 32]} />
            <meshStandardMaterial color="#d9531e" roughness={0.5} />
          </mesh>
          <mesh position={[-0.25, 0.16, 0.15]} rotation={[0.2, 0.4, 0]}>
            <boxGeometry args={[0.24, 0.16, 0.22]} />
            <meshStandardMaterial color="#fffbeb" roughness={0.4} />
          </mesh>
          <mesh position={[0.22, 0.16, -0.1]} rotation={[0.1, -0.3, 0.1]}>
            <boxGeometry args={[0.25, 0.16, 0.22]} />
            <meshStandardMaterial color="#fffbeb" roughness={0.4} />
          </mesh>
          <mesh position={[0.02, 0.18, 0.25]} rotation={[0, 0.2, 0.2]}>
            <boxGeometry args={[0.22, 0.14, 0.2]} />
            <meshStandardMaterial color="#fffbeb" roughness={0.4} />
          </mesh>
        </group>
      )}

      {kind === 'biryani' && (
        <group position={[0, 0.12, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.95, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54]} />
            <meshStandardMaterial color="#f6c453" roughness={0.78} />
          </mesh>
          <mesh position={[0.18, 0.72, 0.16]}>
            <boxGeometry args={[0.16, 0.12, 0.16]} />
            <meshStandardMaterial color="#fef3c7" roughness={0.45} />
          </mesh>
          <mesh position={[-0.2, 0.68, -0.12]}>
            <sphereGeometry args={[0.09, 14, 14]} />
            <meshStandardMaterial color="#15803d" roughness={0.5} />
          </mesh>
        </group>
      )}

      {kind === 'shev' && (
        <group position={[0, 0.2, 0]}>
          <mesh>
            <cylinderGeometry args={[0.95, 0.85, 0.2, 32]} />
            <meshStandardMaterial color="#c83e12" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.45, 0.08, 10, 24]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.18, 0]} rotation={[Math.PI / 2, 0.4, 0]}>
            <torusGeometry args={[0.22, 0.07, 10, 18]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.7} />
          </mesh>
        </group>
      )}

      {kind === 'tandoori' && (
        <group position={[0, 0.24, 0]}>
          {[
            [-0.45, 0, -0.2],
            [0.38, 0, -0.25],
            [-0.25, 0, 0.35],
            [0.42, 0, 0.3],
          ].map(([x, y, z], idx) => (
            <group key={idx} position={[x, y, z]}>
              <mesh castShadow rotation={[0.2, idx * 0.6, 0]}>
                <boxGeometry args={[0.3, 0.24, 0.28]} />
                <meshStandardMaterial color={idx % 2 === 0 ? '#ea580c' : '#16a34a'} roughness={0.55} />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
}

export default function DishShowcase3DCanvas({
  kind,
  modelGlbUrl,
  paused = false,
}: {
  kind: ProceduralDishKind;
  modelGlbUrl?: string;
  paused?: boolean;
}) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={paused ? 'never' : 'demand'}
      camera={{ position: [0, 2.35, 2.8], fov: 40 }}
      gl={{ antialias: true }}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 5, 3]} intensity={1.3} />
      <pointLight position={[-3, 2, -2]} intensity={0.6} color="#fed7aa" />

      {modelGlbUrl ? (
        <WebGLSafeBoundary fallback={<ProceduralDishMesh kind={kind} />}>
          <Suspense fallback={<ProceduralDishMesh kind={kind} />}>
            <OptionalDishGlb url={modelGlbUrl} />
          </Suspense>
        </WebGLSafeBoundary>
      ) : (
        <ProceduralDishMesh kind={kind} />
      )}

      <OrbitControls
        enablePan={false}
        enableZoom={false}
        autoRotate={false}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={Math.PI / 2.2}
      />
    </Canvas>
  );
}
