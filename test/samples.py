"""Writes small test images with known pixels."""
import os, struct, subprocess, sys, zlib
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
def png(name, w, h, f):
    raw = b"".join(b"\0" + b"".join(bytes(f(x, y)) for x in range(w)) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(f"{out}/{name}", "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
# Blue page, a red block at x 200-400, y 100-200, and a see-through right edge.
png("page.png", 800, 600, lambda x, y: (230, 40, 40, 255) if 200 <= x < 400 and 100 <= y < 200 else (0, 0, 0, 0) if x >= 700 else (40, 90, 200, 255))
png("tiny.png", 8, 8, lambda x, y: (255, 200, 0, 255) if (x + y) % 2 else (0, 120, 90, 255))
for ext, fmt in (("jpg", "jpeg"), ("gif", "gif"), ("bmp", "bmp")):
    subprocess.run(["sips", "-s", "format", fmt, f"{out}/page.png", "--out", f"{out}/photo #1.{ext}"], stdout=subprocess.DEVNULL, check=True)
open(f"{out}/logo.svg", "w").write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><script>document.title="ran"</script><rect width="40" height="20" fill="#0a0"/></svg>')
open(f"{out}/broken.png", "w").write("not an image")
