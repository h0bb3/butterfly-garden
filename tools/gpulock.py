"""Cross-process lock so only one GPU job (capture or benchmark) runs at a time.
Keeps screenshots fast and makes GPU timings trustworthy when several agents share the machine."""
import contextlib, os, pathlib, threading, time, uuid

LOCK = pathlib.Path(__file__).resolve().parent.parent / "build" / ".gpu.lock"
STALE = 240.0       # a lock nobody has touched for this long was left by a process that died
HEARTBEAT = 30.0


def touch():
    try:
        os.utime(LOCK, None)
    except OSError:
        pass


def _mine(token):
    try:
        return LOCK.read_text() == token
    except OSError:
        return False


@contextlib.contextmanager
def gpu_lock(timeout=1800.0):
    if os.environ.get("BG_GPU_LOCK") == "held":   # started by tools/check.py, which holds the lock for its parts
        yield
        return
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    token, start = f"{os.getpid()} {uuid.uuid4()}", time.time()
    while True:
        try:
            fd = os.open(str(LOCK), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            os.write(fd, token.encode())
            os.close(fd)
            break
        except FileExistsError:
            try:
                if time.time() - LOCK.stat().st_mtime > STALE:
                    LOCK.unlink()
                    continue
            except OSError:
                pass
            if time.time() - start > timeout:
                raise TimeoutError("gpu lock busy")
            time.sleep(0.2)
        except PermissionError:
            time.sleep(0.2)
    done = threading.Event()

    def beat():     # however long the job takes, the lock stays fresh while this process lives
        while not done.wait(HEARTBEAT):
            if _mine(token):
                touch()
    threading.Thread(target=beat, daemon=True).start()
    try:
        yield
    finally:
        done.set()
        if _mine(token):
            try:
                LOCK.unlink()
            except OSError:
                pass
