import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { TwinAsset } from "../../twin-assets";
import { floorRandom } from "./random";

let armchairFabricTexture: THREE.Texture | null = null;

/** 扶手椅浅色布艺：给纯色坐垫补一层细密织纹，避免看起来像塑料。 */
export function getArmchairFabricTexture() {
  if (armchairFabricTexture) return armchairFabricTexture;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#d9e9f5";
    context.fillRect(0, 0, size, size);
    for (let position = 0; position < size; position += 2) {
      context.strokeStyle = "rgba(255, 255, 255, 0.18)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();
      context.strokeStyle = "rgba(86, 124, 154, 0.12)";
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
    }
    for (let index = 0; index < 1400; index += 1) {
      const x = floorRandom(index * 67 + 43) * size;
      const y = floorRandom(index * 71 + 47) * size;
      context.fillStyle = index % 2 ? "rgba(255, 255, 255, 0.22)" : "rgba(92, 128, 156, 0.14)";
      context.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = 4;
  armchairFabricTexture = texture;
  return texture;
}

export function AssetModel({
  asset,
  position,
  rotation = [0, 0, 0],
  scaleMultiplier = 1,
  heightOverride,
  shadows,
  screenTexture,
}: {
  asset: TwinAsset;
  position: [number, number, number];
  rotation?: [number, number, number];
  scaleMultiplier?: number;
  heightOverride?: number;
  shadows: boolean;
  /** 覆盖模型自带屏幕材质，用于让柜台电脑保持开机显示工作台。 */
  screenTexture?: THREE.Texture;
}) {
  const { scene } = useGLTF(asset.file);
  const gl = useThree((state) => state.gl);
  const cloned = useMemo(() => scene.clone(true), [scene]);
  const screenMaterial = useMemo(() => {
    if (!screenTexture) return null;
    // 该模型的屏幕 UV 落在 1–2 区间，需要用 RepeatWrapping 才能映射回完整画面。
    screenTexture.wrapS = THREE.RepeatWrapping;
    screenTexture.wrapT = THREE.ClampToEdgeWrapping;
    screenTexture.flipY = false;
    screenTexture.anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 16);
    screenTexture.minFilter = THREE.LinearMipmapLinearFilter;
    screenTexture.magFilter = THREE.LinearFilter;
    screenTexture.needsUpdate = true;
    return new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
  }, [screenTexture, gl]);

  const fit = useMemo(() => {
    const box = new THREE.Box3().setFromObject(cloned);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const targetHeight = heightOverride ?? asset.target[1];
    const ratios = [
      asset.target[0] / Math.max(size.x, 0.0001),
      targetHeight / Math.max(size.y, 0.0001),
      asset.target[2] / Math.max(size.z, 0.0001),
    ];
    const scale = Math.min(...ratios) * scaleMultiplier;
    return {
      scale,
      offset: new THREE.Vector3(-center.x, -box.min.y, -center.z),
    };
  }, [asset, cloned, heightOverride, scaleMultiplier]);

  useEffect(() => {
    cloned.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // 模型屏幕统一替换为自发光工作台画面，呈现“已开机”状态。
      if (screenMaterial && materials.some((material) => /screen|display/i.test(material.name ?? ""))) {
        mesh.material = screenMaterial;
        return;
      }
      materials.forEach((material) => {
        const standard = material as THREE.MeshStandardMaterial;
        if ("envMapIntensity" in material) {
          standard.envMapIntensity = 0.5;
        }
        // 软装压掉高光、保留法线织纹：浅色布艺不能靠纯色覆盖，否则会变成塑料。
        if (asset.id === "armchair" && /pillow/i.test(material.name ?? "")) {
          standard.map = getArmchairFabricTexture();
          standard.color.set("#ffffff");
          standard.roughness = 0.96;
          standard.metalness = 0;
          standard.envMapIntensity = 0.22;
          standard.needsUpdate = true;
        } else if (asset.id === "armchair" && /leg/i.test(material.name ?? "")) {
          standard.envMapIntensity = 0.55;
        } else if (asset.id === "armchair") {
          standard.envMapIntensity = 0.4;
          standard.roughness = Math.max(standard.roughness ?? 0.6, 0.55);
        } else if (asset.id === "sofa") {
          standard.envMapIntensity = 0.34;
          standard.roughness = Math.max(standard.roughness ?? 0.6, 0.8);
          standard.metalness = 0;
        }
      });
    });
  }, [asset.id, cloned, shadows, screenMaterial]);

  return (
    <group position={position} rotation={rotation} scale={fit.scale}>
      <primitive object={cloned} position={fit.offset} />
    </group>
  );
}
