import sharp from "sharp";
import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const pub = path.join(root, "public");

async function main() {
  await mkdir(path.join(root, "app"), { recursive: true });
  await copyFile(path.join(pub, "icon.svg"), path.join(root, "app", "icon.svg"));
  await copyFile(path.join(pub, "icon.svg"), path.join(pub, "favicon.svg"));

  await sharp(path.join(pub, "icon.svg")).resize(192, 192).png().toFile(path.join(pub, "icon-192.png"));
  await sharp(path.join(pub, "icon.svg")).resize(512, 512).png().toFile(path.join(pub, "icon-512.png"));
  await sharp(path.join(pub, "icon-maskable.svg")).resize(512, 512).png().toFile(path.join(pub, "icon-maskable-512.png"));
  await sharp(path.join(pub, "icon.svg")).resize(180, 180).png().toFile(path.join(root, "app", "apple-icon.png"));
  await sharp(path.join(pub, "icon.svg")).resize(32, 32).png().toFile(path.join(pub, "favicon-32.png"));
  console.log("Ícones ORVYX gerados em public/ e app/.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
