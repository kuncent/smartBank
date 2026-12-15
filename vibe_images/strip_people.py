import io

path = r"E:\smartBank\apps\web\src\features\twin\scene\people.tsx"
text = io.open(path, encoding="utf-8").read()

start = text.index("/** 岗位形象：每个岗位一套写实人物")
end = text.index(") as unknown as Record<StaffKey, RiggedLook>;") + len(") as unknown as Record<StaffKey, RiggedLook>;\n\n")
text = text[:start] + text[end:]

start = text.index("/** 岗位角色 → 形象：")
end = text.index("// 场景里常驻的人物与全部动作")
text = text[:start] + text[end:]

text = text.replace(
    'import { staffRoster, type NpcAnimKey, type NpcModelKey, type RiggedLook } from "../roles";',
    'import type { NpcAnimKey, NpcModelKey, RiggedLook } from "../roles";',
)

io.open(path, "w", encoding="utf-8", newline="\n").write(text)
print("ok")
