import errno
import os
import pty
import select
import subprocess
import sys
import time
from pathlib import Path

module=Path(sys.argv[1]).resolve().as_uri()
program=f"""
import {{readHidden}} from {module!r};
try {{
 const v=await readHidden(process.stdin,process.stderr,'HIDDEN_PROMPT>',256);
 console.log(v==='tte-fixture-not-a-real-secret'?'NO_ECHO_INPUT_OK':'INPUT_MISMATCH');
}} catch {{
 console.log('CANCELED_OK');
}}
"""
def run(value,expected):
    master,slave=pty.openpty()
    process=subprocess.Popen(['node','--input-type=module','-e',program],
                             stdin=slave,stdout=slave,stderr=slave)
    os.close(slave)
    out=b''
    deadline=time.monotonic()+8
    sent=False
    try:
        while time.monotonic()<deadline:
            wait=max(0,deadline-time.monotonic())
            if not select.select([master],[],[],wait)[0]:
                break
            try:
                x=os.read(master,4096)
            except OSError as e:
                if e.errno==errno.EIO: break
                raise
            if not x: break
            out+=x
            if b'HIDDEN_PROMPT>' in out and not sent:
                # The prompt and setRawMode run synchronously in the child.
                time.sleep(.05)
                os.write(master,value)
                sent=True
        assert sent and expected in out and b'tte-fixture-not-a-real-secret' not in out
        assert process.wait(timeout=1)==0
    finally:
        if process.poll() is None: process.kill()
        os.close(master)
run(b'tte-fixture-not-a-real-secret\r',b'NO_ECHO_INPUT_OK')
run(b'\x03',b'CANCELED_OK')
print('PTY no-echo and Ctrl-C cancellation: PASS')
