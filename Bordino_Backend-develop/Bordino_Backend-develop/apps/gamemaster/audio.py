"""A card's music (2026-12-14): the real length of an uploaded song, and the piece of it that plays.

The maker picks a start and an end in the browser; the server cuts that piece (with a short fade in and
out when asked) into a small AAC file, so the receiver downloads seconds of music, never the whole song.
ffmpeg/ffprobe come from the image (deploy/prod/backend.Dockerfile). Files may live in MinIO, so the
song is copied to a temporary file first; nothing here trusts the file's name or the browser's numbers.
"""

import json
import os
import shutil
import subprocess
import tempfile

from django.core.files.base import ContentFile

PROBE_SECONDS = 20
CUT_SECONDS = 60
FADE = 1.5  # seconds at each end, when the maker wants it (never more than a quarter of the piece)


class AudioError(Exception):
    pass


def available() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def _to_temp(src) -> str:
    """A readable file's bytes (an upload or a stored FieldFile) in a temporary path of our own."""
    fd, path = tempfile.mkstemp(prefix="gm-song-")
    try:
        with os.fdopen(fd, "wb") as out:
            src.open("rb")
            src.seek(0)
            for chunk in iter(lambda: src.read(1 << 20), b""):
                out.write(chunk)
            src.seek(0)
    except Exception:
        os.unlink(path)
        raise
    return path


def duration(src) -> float:
    """The song's real length in seconds (AudioError when it is not audio ffmpeg can read)."""
    path = _to_temp(src)
    try:
        r = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_type:format=duration", "-of", "json", path],
            capture_output=True,
            timeout=PROBE_SECONDS,
            check=False,
        )
        info = json.loads(r.stdout or b"{}")
        if r.returncode != 0 or not info.get("streams"):
            raise AudioError("not audio")
        secs = float((info.get("format") or {}).get("duration") or 0)
        if secs <= 0:
            raise AudioError("no length")
        return secs
    except (ValueError, subprocess.TimeoutExpired) as exc:
        raise AudioError("unreadable") from exc
    finally:
        os.unlink(path)


def cut(src, start: float, end: float, fade: bool) -> ContentFile:
    """The piece [start, end) of a song as AAC in an .m4a (stereo, 44.1 kHz, 128 kb/s, playable at once)."""
    length = end - start
    path = _to_temp(src)
    fd, out = tempfile.mkstemp(prefix="gm-clip-", suffix=".m4a")
    os.close(fd)
    try:
        filters = []
        if fade:
            f = min(FADE, length / 4)
            filters = [f"afade=t=in:st=0:d={f:.2f}", f"afade=t=out:st={max(0.0, length - f):.2f}:d={f:.2f}"]
        cmd = ["ffmpeg", "-v", "error", "-y", "-ss", f"{start:.2f}", "-t", f"{length:.2f}", "-i", path, "-vn", "-map", "0:a:0", "-ac", "2", "-ar", "44100", "-c:a", "aac", "-b:a", "128k"]
        if filters:
            cmd += ["-af", ",".join(filters)]
        cmd += ["-movflags", "+faststart", out]
        r = subprocess.run(cmd, capture_output=True, timeout=CUT_SECONDS, check=False)
        if r.returncode != 0 or os.path.getsize(out) < 1000:
            raise AudioError("cut failed")
        with open(out, "rb") as f:
            return ContentFile(f.read(), name="clip.m4a")
    except subprocess.TimeoutExpired as exc:
        raise AudioError("too slow") from exc
    finally:
        os.unlink(path)
        os.unlink(out)
