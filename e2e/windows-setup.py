"""Menjalankan pemasang Windows seperti pengguna, saat Habitku masih terbuka.
Gagal bila pemasang menampilkan dialog "Habitku is running"."""
import subprocess
import sys
import time

from pywinauto import Desktop

setup = subprocess.Popen([sys.argv[1]])
clicked = []
end = time.time() + 240
while time.time() < end and setup.poll() is None:
    for w in Desktop(backend="win32").windows(class_name="#32770"):
        try:
            if not any(n in w.window_text() for n in ("Habitku", "Habit Tracker")):  # nama lama: dialog dari versi sebelum ganti nama
                continue
            children = w.children()
            text = " ".join(c.window_text() for c in children)
            if "is running" in text or "cannot be closed" in text:
                sys.exit(f"Pemasang masih menampilkan dialog: {text}")
            for c in children:
                name = c.window_text().replace("&", "")
                if name in ("Next >", "Install", "Finish") and c.is_visible() and c.is_enabled():
                    c.click()
                    clicked.append(name)
                    time.sleep(1)
                    break
        except Exception as e:  # jendela berganti halaman saat dibaca
            print("lewati:", e)
    time.sleep(0.3)
if setup.poll() is None:
    sys.exit(f"Pemasang tidak selesai. Tombol yang ditekan: {clicked}")
if "Finish" not in clicked:
    sys.exit(f"Pemasang berhenti sebelum selesai: {clicked}")
print("ok  pemasang selesai tanpa dialog, tombol:", clicked)
