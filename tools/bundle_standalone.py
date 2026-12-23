#!/usr/bin/env python3
"""Bundle MM Cafe Dash Stage 3 Arcade Edition into a single self-contained 16:9 HTML artifact."""
import base64
import os
import re

PROJECT_DIR = "/home/antigravity/mm-cafe-dash"
ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/e8dbb72a-aa89-48b8-a692-480b8b919df5"
OUT_HTML = os.path.join(ARTIFACT_DIR, "mm-cafe-dash.html")


def read_file(rel):
    with open(os.path.join(PROJECT_DIR, rel), "r", encoding="utf-8") as f:
        return f.read()


def encode_webp_file(rel):
    path = os.path.join(PROJECT_DIR, rel)
    with open(path, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    return f"data:image/webp;base64,{b64}"


def strip_module_syntax(js_code):
    js_code = re.sub(r"import\s+\{[\s\S]*?\}\s+from\s+['\"][^'\"]+['\"];?\s*\n?", "", js_code)
    js_code = re.sub(r"import\s+[^;]+;\s*\n?", "", js_code)
    js_code = re.sub(r"^export\s+(?=(const|let|var|function|async\s+function|class)\b)", "", js_code, flags=re.MULTILINE)
    return js_code


def main():
    html = read_file("index.html")
    css = read_file("styles.css")

    replacements = {}
    for ch in ["hanna", "iris", "wai"]:
        replacements[f"assets/atlas/{ch}.webp"] = encode_webp_file(f"assets/atlas/{ch}.webp")
        replacements[f"assets/atlas/{ch}.png"] = ""
        replacements[f"assets/keyart/{ch}_hero.webp"] = encode_webp_file(f"assets/keyart/{ch}_hero.webp")
        replacements[f"assets/keyart/{ch}_hero.png"] = ""
        replacements[f"assets/keyart/{ch}_bust.webp"] = encode_webp_file(f"assets/keyart/{ch}_bust.webp")
        replacements[f"assets/keyart/{ch}_bust.png"] = ""

    js_parts = []
    for mod in [
        "src/atlas_manifest.js",
        "src/config.js",
        "src/audio.js",
        "src/leaderboard.js",
        "src/sprites.js",
        "src/game.js",
    ]:
        js_parts.append(f"// ===== {mod} =====\n" + strip_module_syntax(read_file(mod)))
    bundle_js = "\n\n".join(js_parts)

    for rel_path, data_uri in replacements.items():
        html = html.replace(rel_path, data_uri)
        bundle_js = bundle_js.replace(rel_path, data_uri)

    html = html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>\n{css}\n</style>")
    html = html.replace(
        '<script type="module" src="src/game.js"></script>',
        f"<script>\n(() => {{\n{bundle_js}\n}})();\n</script>",
    )

    scratch_js = os.path.join(ARTIFACT_DIR, "scratch", "bundle_v3_check.js")
    os.makedirs(os.path.dirname(scratch_js), exist_ok=True)
    with open(scratch_js, "w", encoding="utf-8") as f:
        f.write(f"(() => {{\n{bundle_js}\n}})();\n")

    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Standalone HTML written: {OUT_HTML} ({os.path.getsize(OUT_HTML):,} bytes)")
    print(f"Scratch JS written: {scratch_js}")


if __name__ == "__main__":
    main()
