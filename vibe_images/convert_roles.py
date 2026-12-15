import glob
import os
from PIL import Image

SRC = r"E:\smartBank\vibe_images"
OUT = r"E:\smartBank\apps\web\public\assets\training\roles"
SHEET = r"E:\smartBank\vibe_images\_sheet.png"
os.makedirs(OUT, exist_ok=True)

keys = [
    "tellerA", "tellerB", "tellerC", "serviceTeller", "accountManager", "vaultKeeper",
    "cardTeller", "lobbyManager", "wealthManager", "creditManager", "auditor", "reviewer",
]

thumbs = []
for key in keys:
    matches = sorted(glob.glob(os.path.join(SRC, f"role-{key}_*.png")))
    if not matches:
        print("MISSING", key)
        continue
    image = Image.open(matches[-1]).convert("RGB")
    width, height = image.size
    image = image.crop((0, 0, width, height - 60))  # 去掉右下角「AI生成」水印
    target_width = 640
    image = image.resize((target_width, round(image.height * target_width / image.width)), Image.LANCZOS)
    image.save(os.path.join(OUT, f"{key}.webp"), "WEBP", quality=82, method=6)
    thumbs.append((key, image.resize((200, 267), Image.LANCZOS)))
    print(key, os.path.getsize(os.path.join(OUT, f"{key}.webp")) // 1024, "KB")

cols = 4
rows = (len(thumbs) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 200, rows * 267), "white")
for index, (_, thumb) in enumerate(thumbs):
    sheet.paste(thumb, ((index % cols) * 200, (index // cols) * 267))
sheet.save(SHEET)
print("sheet", SHEET)
