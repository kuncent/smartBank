/**
 * 把 Rocketbox 的走路 FBX 转成项目用的动画 GLB（walk_m.glb / walk_f.glb）。
 *
 * 处理要点：
 * - 只保留旋转轨道 + 骨盆位移（走路的上下起伏），位移/缩放其余轨道全部丢掉；
 * - 根位移（Bip01.position）是走路的前进位移，3D 里由场景负责移动人物，这里丢弃做「原地走」；
 * - FBX 的位移单位是厘米，骨盆位移乘 0.01 转成米。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

// GLTFExporter 用 FileReader 读回二进制 Blob，Node 里没有，垫一个最小实现。
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

const [, , input, output] = process.argv;
const buffer = readFileSync(input);
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const object = new FBXLoader().parse(arrayBuffer, "");
const source = object.animations[0];
if (!source) throw new Error("FBX 里没有动画");

// FBX 里带的灯光/相机导出时会被 GLTFExporter 拒绝，先摘掉。
const extras = [];
object.traverse((node) => {
  if (node.isLight || node.isCamera) extras.push(node);
});
extras.forEach((node) => node.parent?.remove(node));

const tracks = source.tracks.filter((track) => {
  const dot = track.name.lastIndexOf(".");
  const name = track.name.slice(0, dot);
  const property = track.name.slice(dot + 1);
  if (property === "quaternion") return true;
  if (property === "position" && name === "Bip01_Pelvis") return true;
  return false;
});

for (const track of tracks) {
  if (!track.name.endsWith(".position")) continue;
  const values = track.values;
  for (let index = 0; index < values.length; index += 1) values[index] *= 0.01;
}

const clip = new source.constructor(source.name, source.duration, tracks);
const exporter = new GLTFExporter();
const glb = await exporter.parseAsync(object, { binary: true, animations: [clip] });
writeFileSync(output, Buffer.from(glb));
console.log("wrote", output, (glb.byteLength / 1024).toFixed(0) + "KB", "tracks", tracks.length, "duration", source.duration.toFixed(3));
