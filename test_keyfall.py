import io, wave, unittest
import numpy as np
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import redirect_stderr
from subprocess import CompletedProcess
from unittest.mock import patch

def melody():
    buf=io.BytesIO()
    with wave.open(buf,'wb') as wav:
        wav.setparams((1,2,22050,0,'NONE',''))
        t=np.arange(22050)/22050
        for p in (60,64,67):
            phase=2*np.pi*440*2**((p-69)/12)*t
            sound=sum(np.sin(i*phase)/i for i in range(1,5))*np.exp(-4*t)
            wav.writeframes((sound*11000).astype('<i2').tobytes())
    return buf.getvalue()

class Tests(unittest.TestCase):
    def test_link(self):
        from server import video_id
        self.assertEqual(video_id('https://youtu.be/abcdefghijk?t=1'),'abcdefghijk')
        with self.assertRaises(ValueError):
            video_id('https://localhost/watch?v=abcdefghijk')

    def test_blocked(self):
        from server import fetch, VerificationRequired
        error='ERROR: Sign in to confirm you’re not a bot.\n'+'More detail\n'*1000+ 'https://example.org/file?token=test-secret \x1b[31mlast line'
        log=io.StringIO()
        with patch('server.subprocess.run',return_value=CompletedProcess([],1,b'',error.encode())), redirect_stderr(log):
            with self.assertRaises(VerificationRequired):
                fetch('https://youtu.be/abcdefghijk','.')
        line=log.getvalue()
        self.assertTrue(line.startswith('yt-dlp exit 1 '))
        self.assertIn('\\x1b[31mlast line',line)
        self.assertNotIn('test-secret',line)
        self.assertEqual(len(line.splitlines()),1)
        self.assertLess(len(line),2500)

    def test_notes(self):
        from server import analyze
        with TemporaryDirectory() as folder:
            path=Path(folder)/'sample'
            path.write_bytes(melody())
            notes,duration=analyze(path)
            self.assertEqual(len(notes),3)
            self.assertEqual(duration,3)
            for i,p in enumerate((60,64,67)):
                self.assertTrue(any(n==p and abs(t-i)<.1 for n,t,d in notes))

if __name__=='__main__':
    unittest.main()
