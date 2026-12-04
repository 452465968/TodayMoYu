# -*- coding: utf-8 -*-
"""构建「今天摸了吗」Android APK（无需 Gradle，直接用 Android SDK 工具链）。

前置：Android SDK commandline-tools + platforms;android-35 + build-tools;35.0.0。
默认 SDK 路径 /tmp/android-sdk，可用 ANDROID_SDK_ROOT 覆盖。

    python3 android/build_apk.py
    ANDROID_SDK_ROOT=/path/to/sdk python3 android/build_apk.py

产物：../今天摸了吗_Android版.apk（debug 签名，可直接安装）。
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
APP = ANDROID / "app" / "src" / "main"
PACKAGE = "com/shu1nm/todaymoyu"
APP_VERSION = "1.6.0"


def run(cmd: list[str], **kwargs) -> subprocess.CompletedProcess:
    print("  $", " ".join(str(c) for c in cmd[:6]) + (" ..." if len(cmd) > 6 else ""))
    return subprocess.run([str(c) for c in cmd], check=True, **kwargs)


def build(sdk_root: Path, output: Path) -> None:
    bt = sdk_root / "build-tools" / "35.0.0"
    android_jar = sdk_root / "platforms" / "android-35" / "android.jar"
    for tool in ("aapt2", "d8", "apksigner", "zipalign"):
        if not (bt / tool).is_file():
            raise SystemExit(f"缺少 Android SDK 工具：{bt / tool}")
    if not android_jar.is_file():
        raise SystemExit(f"缺少 Android SDK 平台：{android_jar}")

    work = ANDROID / "build"
    if work.exists():
        shutil.rmtree(work)
    compiled, gen, classes, dex = (work / n for n in ("compiled", "gen", "classes", "dex"))
    for p in (compiled, gen, classes, dex):
        p.mkdir(parents=True, exist_ok=True)

    print("=== 1/6 编译资源 ===")
    res_files = [APP / "res" / "values" / "styles.xml", APP / "res" / "drawable" / "ic_launcher.xml"]
    run([bt / "aapt2", "compile", "-o", compiled, *res_files])
    flats = sorted(compiled.glob("*.flat"))
    if len(flats) != len(res_files):
        raise SystemExit("资源编译结果数量不符")
    base = work / "base.apk"
    run([bt / "aapt2", "link", "-o", base, "-I", android_jar,
         "--manifest", APP / "AndroidManifest.xml", "--java", gen,
         "--min-sdk-version", "23", "--target-sdk-version", "35",
         "--version-code", "1", "--version-name", APP_VERSION,
         "--auto-add-overlay", *flats])

    print("=== 2/6 编译 Java ===")
    java_sources = [gen / PACKAGE / "R.java",
                    APP / "java" / PACKAGE / "MainActivity.java"]
    for p in java_sources:
        if not p.is_file():
            raise SystemExit(f"缺少 Java 源文件：{p}")
    run(["javac", "-encoding", "UTF-8", "-source", "17", "-target", "17",
         "-classpath", android_jar, "-d", classes, *java_sources])

    print("=== 3/6 生成 DEX ===")
    class_files = sorted(classes.rglob("*.class"))
    if not class_files:
        raise SystemExit("javac 未产出 class")
    run([bt / "d8", "--lib", android_jar, "--min-api", "23",
         "--output", dex, *class_files])
    classes_dex = dex / "classes.dex"
    if not classes_dex.is_file():
        raise SystemExit("d8 未产出 classes.dex")

    print("=== 4/6 写入 DEX 与 assets ===")
    merged = work / "merged.apk"
    with zipfile.ZipFile(base) as src, zipfile.ZipFile(merged, "w", zipfile.ZIP_DEFLATED) as out:
        for info in src.infolist():
            out.writestr(info, src.read(info.filename))
        out.write(classes_dex, "classes.dex")
        assets = APP / "assets" / "app"
        for path in sorted(assets.rglob("*")):
            if path.is_file():
                out.write(path, Path("assets/app") / path.relative_to(assets))

    print("=== 5/6 对齐 + 签名 ===")
    aligned = work / "aligned.apk"
    run([bt / "zipalign", "-f", "-p", "4", merged, aligned])
    keystore = ANDROID / "debug.keystore"
    if not keystore.is_file():
        run(["keytool", "-genkeypair", "-v", "-keystore", keystore,
             "-storepass", "android", "-keypass", "android",
             "-alias", "androiddebugkey", "-keyalg", "RSA", "-keysize", "2048",
             "-validity", "10000", "-dname", "CN=Android Debug,O=Android,C=US"])
    output.parent.mkdir(parents=True, exist_ok=True)
    run([bt / "apksigner", "sign", "--ks", keystore,
         "--ks-pass", "pass:android", "--key-pass", "pass:android",
         "--v1-signing-enabled", "true", "--v2-signing-enabled", "true",
         "--out", output, aligned])

    print("=== 6/6 校验 ===")
    run([bt / "apksigner", "verify", "--verbose", output])
    run([bt / "aapt2", "dump", "badging", output], stdout=subprocess.DEVNULL)
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    print(f"  产物: {output} ({output.stat().st_size / 1024 / 1024:.1f} MB)")
    print(f"  SHA256: {digest}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sdk", type=Path,
                    default=Path(os.environ.get("ANDROID_SDK_ROOT", "/tmp/android-sdk")))
    ap.add_argument("--output", type=Path,
                    default=ROOT.parent / "今天摸了吗_Android版.apk")
    args = ap.parse_args()
    build(args.sdk.resolve(), args.output.resolve())


if __name__ == "__main__":
    main()
