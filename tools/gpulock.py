"""Cross-process lock so only one GPU job (capture or benchmark) runs at a time.
Keeps screenshots fast and makes GPU timings trustworthy when several agents share the machine.
The operating system holds it, on an open file: it is let go when the process ends, however it ends."""
import contextlib, os, pathlib, sys, time

LOCK = pathlib.Path(__file__).resolve().parent.parent / "build" / ".gpu.lock"

if os.name == "nt":
    import msvcrt

    def _try(fd):
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
else:
    import fcntl

    def _try(fd):
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)


@contextlib.contextmanager
def gpu_lock(timeout=1800.0):
    if os.environ.get("BG_GPU_LOCK") == "held":   # started by tools/check.py, which holds the lock for its parts
        yield
        return
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    start, told = time.time(), False
    fd = os.open(str(LOCK), os.O_CREAT | os.O_RDWR)     # the file itself stays: removing it would let two in
    try:
        while True:
            try:
                _try(fd)
                break
            except OSError:
                if time.time() - start > timeout:
                    raise TimeoutError("gpu lock busy") from None
                if not told and time.time() - start > 3:
                    told = True
                    print("[gpu] another job has the GPU: waiting for it", file=sys.stderr, flush=True)
                time.sleep(0.2)
        yield
    finally:
        os.close(fd)
