/** 固定种子的伪随机数：程序化贴图用它取点，保证每次生成的纹理一致。 */
export function floorRandom(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}
