import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, OrbitControls, useGLTF } from '@react-three/drei';
import type * as THREE from 'three';
import { WebGLSafeBoundary } from './WebGLSafeBoundary';

function OptionalGlbModel({ url }: { url: string }) {
  const gltf = useGLTF(url);
  return <primitive object={gltf.scene} scale={1.25} position={[0, -0.35, 0]} />;
}

function ProceduralSavaliThali() {
  const herbRef = useRef<THREE.Group | null>(null);

  // Subtle breathing float only on garnish leaves, plate itself stays steady for readability
  useFrame(({ clock }) => {
    if (herbRef.current) {
      herbRef.current.position.y = Math.sin(clock.getElapsedTime() * 1.3) * 0.04;
    }
  });

  return (
    <group position={[0, -0.15, 0]}>
      {/* Main Brass-Gold Rim Thali */}
      <mesh receiveShadow castShadow position={[0, 0, 0]}>
        <cylinderGeometry args={[2.1, 1.95, 0.14, 48]} />
        <meshStandardMaterial color="#e7b65c" metalness={0.55} roughness={0.28} />
      </mesh>
      <mesh receiveShadow position={[0, 0.06, 0]}>
        <cylinderGeometry args={[1.92, 1.88, 0.05, 48]} />
        <meshStandardMaterial color="#fff7eb" metalness={0.25} roughness={0.35} />
      </mesh>

      {/* Katori 1: Paneer Butter Masala */}
      <group position={[-0.78, 0.22, -0.68]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.48, 0.38, 0.32, 32]} />
          <meshStandardMaterial color="#d4a24c" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.12, 0]}>
          <cylinderGeometry args={[0.44, 0.42, 0.08, 28]} />
          <meshStandardMaterial color="#d9521b" roughness={0.55} />
        </mesh>
        {/* Paneer cubes */}
        <mesh position={[-0.12, 0.18, 0.05]} rotation={[0.2, 0.4, 0]}>
          <boxGeometry args={[0.14, 0.1, 0.14]} />
          <meshStandardMaterial color="#fffbeb" roughness={0.4} />
        </mesh>
        <mesh position={[0.12, 0.18, -0.06]} rotation={[0.1, -0.3, 0.1]}>
          <boxGeometry args={[0.15, 0.1, 0.13]} />
          <meshStandardMaterial color="#fffbeb" roughness={0.4} />
        </mesh>
      </group>

      {/* Katori 2: Dal Tadka */}
      <group position={[0.18, 0.22, -0.92]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.44, 0.35, 0.3, 32]} />
          <meshStandardMaterial color="#d4a24c" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.11, 0]}>
          <cylinderGeometry args={[0.4, 0.38, 0.08, 28]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} />
        </mesh>
      </group>

      {/* Katori 3: Boondi Raita */}
      <group position={[1.02, 0.22, -0.36]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.42, 0.34, 0.28, 32]} />
          <meshStandardMaterial color="#d4a24c" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <cylinderGeometry args={[0.38, 0.36, 0.07, 28]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>
      </group>

      {/* Saffron Jeera Rice Mound */}
      <group position={[-0.62, 0.15, 0.56]}>
        <mesh castShadow>
          <sphereGeometry args={[0.58, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.8} />
        </mesh>
        <mesh position={[0.08, 0.56, 0.04]}>
          <sphereGeometry args={[0.05, 12, 12]} />
          <meshStandardMaterial color="#15803d" roughness={0.6} />
        </mesh>
      </group>

      {/* Tandoori Butter Naan */}
      <group position={[0.62, 0.15, 0.58]} rotation={[0.05, -0.35, 0]}>
        <mesh castShadow scale={[1.15, 0.16, 0.85]}>
          <sphereGeometry args={[0.62, 24, 16]} />
          <meshStandardMaterial color="#efc87d" roughness={0.78} />
        </mesh>
        <mesh position={[0.15, 0.1, 0.05]}>
          <cylinderGeometry args={[0.08, 0.08, 0.02, 12]} />
          <meshStandardMaterial color="#9a4e12" roughness={0.9} />
        </mesh>
      </group>

      {/* Gulab Jamun Sweet Bowl */}
      <group position={[0.02, 0.2, 1.05]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.3, 0.24, 0.22, 24]} />
          <meshStandardMaterial color="#d4a24c" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <sphereGeometry args={[0.14, 18, 18]} />
          <meshStandardMaterial color="#7c2d12" roughness={0.35} />
        </mesh>
      </group>

      {/* Floating Spices & Herbs */}
      <group ref={herbRef}>
        <Float speed={1.5} rotationIntensity={0.35} floatIntensity={0.35}>
          {/* Coriander Leaf 1 */}
          <mesh position={[-1.75, 0.95, 0.4]} rotation={[0.4, 0.2, 0.5]} scale={[1.4, 0.15, 0.85]}>
            <sphereGeometry args={[0.14, 12, 12]} />
            <meshStandardMaterial color="#16a34a" roughness={0.5} />
          </mesh>
          {/* Red Chilli */}
          <mesh position={[1.75, 1.05, -0.3]} rotation={[0.3, 0.5, 0.9]}>
            <capsuleGeometry args={[0.06, 0.36, 8, 12]} />
            <meshStandardMaterial color="#dc2626" roughness={0.35} />
          </mesh>
          {/* Cardamom Pod */}
          <mesh position={[1.55, 0.72, 0.85]} rotation={[0.2, 0.7, 0.4]} scale={[1.3, 0.8, 0.8]}>
            <sphereGeometry args={[0.09, 12, 12]} />
            <meshStandardMaterial color="#65a30d" roughness={0.65} />
          </mesh>
          {/* Star Anise Accent */}
          <mesh position={[-1.55, 0.72, -0.75]} rotation={[0.5, 0.2, 0.3]}>
            <octahedronGeometry args={[0.12, 0]} />
            <meshStandardMaterial color="#92400e" roughness={0.6} />
          </mesh>
        </Float>
      </group>
    </group>
  );
}

export default function HeroPlate3DCanvas({
  modelGlbUrl,
  paused = false,
}: {
  modelGlbUrl?: string;
  paused?: boolean;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      frameloop={paused ? 'never' : 'always'}
      camera={{ position: [0, 3.25, 3.9], fov: 40 }}
      gl={{ antialias: true, powerPreference: 'default' }}
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[4, 6, 4]} intensity={1.35} castShadow />
      <pointLight position={[-4, 3, -2]} intensity={0.65} color="#ffd8a8" />

      {modelGlbUrl ? (
        <WebGLSafeBoundary fallback={<ProceduralSavaliThali />}>
          <Suspense fallback={<ProceduralSavaliThali />}>
            <OptionalGlbModel url={modelGlbUrl} />
          </Suspense>
        </WebGLSafeBoundary>
      ) : (
        <ProceduralSavaliThali />
      )}

      <OrbitControls
        enablePan={false}
        enableZoom={false}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={Math.PI / 2.25}
      />
    </Canvas>
  );
}
