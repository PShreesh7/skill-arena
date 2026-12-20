import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export type ShopCategory = 'course' | 'expert' | 'cosmetic' | 'boost';
export type ShopRarity = 'common' | 'rare' | 'epic' | 'legendary';

interface VaultPalette {
  bg: string;
  card: string;
  primary: string;
  secondary: string;
  accent: string;
  purple: string;
  border: string;
}

function rarityColor(rarity: ShopRarity, p: VaultPalette): string {
  switch (rarity) {
    case 'legendary': return p.secondary;
    case 'epic': return p.purple;
    case 'rare': return p.primary;
    default: return p.accent;
  }
}

function CircuitFloor({ palette, accentHex }: { palette: VaultPalette; accentHex: string }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = palette.card;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, 248, 248);
      ctx.lineWidth = 1;
      for (let i = 32; i < 256; i += 32) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
      }
      ctx.fillStyle = accentHex;
      ctx.fillRect(6, 6, 26, 3);
      ctx.fillRect(6, 6, 3, 26);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(8, 8);
    return map;
  }, [palette, accentHex]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-1.55}>
      <planeGeometry args={[28, 28]} />
      <meshStandardMaterial map={texture} metalness={0.6} roughness={0.48} />
    </mesh>
  );
}

function VaultArtifact({
  category,
  color,
  owned,
  motion,
}: {
  category: ShopCategory;
  color: string;
  owned: boolean;
  motion: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const t = useRef(0);

  useFrame((_, rawDelta) => {
    if (!motion) return;
    const d = Math.min(rawDelta, 0.05);
    t.current += d;
    if (group.current) {
      group.current.rotation.y += d * (owned ? 0.9 : 0.55);
      group.current.position.y = 0.25 + Math.sin(t.current * 2) * 0.14;
    }
    if (ring.current) {
      ring.current.rotation.z -= d * 0.65;
      ring.current.rotation.x = Math.PI / 2 + Math.sin(t.current) * 0.12;
    }
  });

  return (
    <group>
      {/* Glowing hex pedestal */}
      <mesh position={[0, -1.25, 0]}>
        <cylinderGeometry args={[1.65, 2.0, 0.45, 6]} />
        <meshStandardMaterial color="#0b1220" metalness={0.8} roughness={0.25} />
      </mesh>
      <mesh position={[0, -1.0, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.38, 1.56, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={owned ? 2.4 : 1.5} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -1.48, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[2.1, 2.25, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.8} side={THREE.DoubleSide} />
      </mesh>

      {/* Center holographic artifact */}
      <group ref={group} position={[0, 0.25, 0]}>
        {category === 'course' && (
          <mesh>
            <octahedronGeometry args={[1.05, 0]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={owned ? 0.9 : 0.45} metalness={0.7} roughness={0.18} />
          </mesh>
        )}
        {category === 'expert' && (
          <mesh>
            <torusKnotGeometry args={[0.72, 0.22, 96, 12]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={owned ? 0.95 : 0.5} metalness={0.82} roughness={0.2} />
          </mesh>
        )}
        {category === 'cosmetic' && (
          <group>
            <mesh>
              <icosahedronGeometry args={[0.85, 0]} />
              <meshStandardMaterial color={color} wireframe emissive={color} emissiveIntensity={1.6} />
            </mesh>
            <mesh>
              <icosahedronGeometry args={[0.45, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} metalness={0.6} roughness={0.2} />
            </mesh>
          </group>
        )}
        {category === 'boost' && (
          <group>
            <mesh rotation-z={Math.PI / 6}>
              <dodecahedronGeometry args={[0.82, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} metalness={0.75} roughness={0.15} />
            </mesh>
          </group>
        )}
      </group>

      {/* Orbiting Circuit Rush energy ring */}
      <mesh ref={ring} position={[0, 0.15, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[1.85, 0.035, 8, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2} />
      </mesh>
    </group>
  );
}

export interface ShopVault3DProps {
  itemName: string;
  category: ShopCategory;
  rarity: ShopRarity;
  cost: number;
  owned: boolean;
  equipped: boolean;
  onAction: () => void;
  busy?: boolean;
  canAfford: boolean;
}

export default function ShopVault3D({
  itemName,
  category,
  rarity,
  cost,
  owned,
  equipped,
  onAction,
  busy = false,
  canAfford,
}: ShopVault3DProps) {
  const [palette, setPalette] = useState<VaultPalette | null>(null);
  const [webglOk, setWebglOk] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const tok = (name: string) => `hsl(${css.getPropertyValue(name).trim().split(/\s+/).join(', ')})`;
    setPalette({
      bg: tok('--background'),
      card: tok('--card'),
      primary: tok('--primary'),
      secondary: tok('--secondary'),
      accent: tok('--accent'),
      purple: tok('--glow-purple'),
      border: tok('--border'),
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('webgl2') || canvas.getContext('webgl');
    setWebglOk(Boolean(ctx));
    ctx?.getExtension('WEBGL_lose_context')?.loseContext();

    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const accent = palette ? rarityColor(rarity, palette) : '#00e5ff';

  return (
    <div className="relative h-[340px] sm:h-[380px] w-full overflow-hidden border border-primary/35 bg-card/80 rounded-sm">
      {webglOk && palette ? (
        <Canvas
          dpr={1}
          camera={{ position: [0, 1.5, 5.4], fov: 42 }}
          gl={{ antialias: true, powerPreference: 'low-power' }}
        >
          <color attach="background" args={[palette.bg]} />
          <fog attach="fog" args={[palette.bg, 8, 22]} />
          <ambientLight intensity={0.7} />
          <directionalLight position={[3, 7, 5]} intensity={2.2} color="#ffffff" />
          <pointLight position={[0, 3, 2]} intensity={32} color={accent} />
          <Environment resolution={64}>
            <Lightformer intensity={3} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} color="#ffffff" />
            <Lightformer intensity={2} position={[-5, 2, 0]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} color={accent} />
          </Environment>
          <Suspense fallback={null}>
            <CircuitFloor palette={palette} accentHex={accent} />
            <VaultArtifact category={category} color={accent} owned={owned} motion={!reduced} />
          </Suspense>
          <OrbitControls
            enablePan={false}
            enableZoom={false}
            autoRotate={!reduced}
            autoRotateSpeed={1.1}
            minPolarAngle={Math.PI / 3.2}
            maxPolarAngle={Math.PI / 2.05}
          />
        </Canvas>
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/10 via-background to-secondary/10">
          <div className="text-center font-mono text-xs uppercase text-muted-foreground">
            3D preview unavailable (WebGL off)
          </div>
        </div>
      )}

      {/* Circuit Rush HUD overlay */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4 bg-gradient-to-b from-background/85 to-transparent">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-accent">
            // 3D Vault Preview • {category}
          </p>
          <h3 className="font-display text-lg sm:text-xl font-bold text-foreground mt-0.5">{itemName}</h3>
        </div>
        <span className={`font-mono text-[10px] uppercase font-bold px-2.5 py-1 border rounded-sm ${
          rarity === 'legendary'
            ? 'border-secondary/60 bg-secondary/15 text-secondary'
            : rarity === 'epic'
            ? 'border-glow-purple/60 bg-glow-purple/15 text-glow-purple'
            : rarity === 'rare'
            ? 'border-primary/60 bg-primary/15 text-primary'
            : 'border-accent/60 bg-accent/15 text-accent'
        }`}>
          {rarity}
        </span>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 p-4 bg-gradient-to-t from-background/95 via-background/70 to-transparent">
        <p className="font-mono text-xs text-muted-foreground">
          {owned ? (equipped ? 'STATUS: EQUIPPED IN LOADOUT' : 'STATUS: OWNED IN INVENTORY') : `PRICE: ${cost.toLocaleString()} CC • DRAG TO ROTATE`}
        </p>
        <button
          type="button"
          onClick={onAction}
          disabled={busy || (!owned && !canAfford)}
          className={`px-5 py-2.5 rounded-sm font-display text-xs font-bold uppercase tracking-wider transition-all disabled:opacity-50 ${
            owned
              ? equipped
                ? 'bg-accent/20 text-accent border border-accent/50 hover:bg-accent/30'
                : 'bg-accent text-accent-foreground hover:bg-accent/90'
              : canAfford
              ? 'bg-primary text-primary-foreground hover:bg-primary/90'
              : 'bg-muted text-muted-foreground cursor-not-allowed'
          }`}
        >
          {busy
            ? 'Processing...'
            : owned
            ? equipped
              ? 'Unequip'
              : 'Equip Item'
            : canAfford
            ? `Purchase • ${cost} CC`
            : `Need ${cost} CC`}
        </button>
      </div>
    </div>
  );
}
