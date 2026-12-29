import os, time, json, re, subprocess, tempfile, threading, sys, zipfile
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
import numpy as np
import onnxruntime as ort
import imageio_ffmpeg
import piano

root = Path(__file__).resolve().parent
cloud = 'PORT' in os.environ
public_origin = 'https://keyfall-piano.onrender.com'
saved = {'3wh2SbSEmh0':'flower-dance.json','Myx39SJ5uQs':'alice-piano.json','SDlGRhAXAYw':'viva.json'}
recent = []
options = ort.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1
with zipfile.ZipFile(next((root/'.venv').glob('basic_pitch*.whl'))) as wheel:
    model = ort.InferenceSession(wheel.read(next(n for n in wheel.namelist() if n.endswith('.onnx'))), sess_options=options, providers=['CPUExecutionProvider'])
lock = threading.Lock()

def video_id(link):
    u = urlsplit(link.strip())
    parts = u.path.strip('/').split('/')
    key = ''
    if u.hostname == 'youtu.be':
        key = parts[0]
    elif u.hostname in ('youtube.com','www.youtube.com','music.youtube.com','m.youtube.com'):
        if u.path == '/watch':
            key = parse_qs(u.query).get('v',[''])[0]
        elif len(parts)==2 and parts[0] in ('shorts','embed','live'):
            key = parts[1]
    if not re.fullmatch('[a-zA-Z0-9_-]{11}',key):
        raise ValueError('Dán đường dẫn YouTube hợp lệ.')
    return key

class VerificationRequired(ValueError):
    pass

def fetch(link, folder):
    url = 'https://www.youtube.com/watch?v='+video_id(link)
    cmd = [sys.executable,'-m','yt_dlp','--ignore-config','--no-playlist','--js-runtimes',
           'node:'+str(root/'.venv/bin/node'),'--match-filter','!is_live & duration <= 600',
           '--max-filesize','100M','--no-cache-dir','--no-progress','--no-simulate',
           '--print','after_move:%(title)j','-f','bestaudio/best','-o','audio.%(ext)s',url]
    p = subprocess.run(cmd,cwd=folder,capture_output=True,timeout=120)
    if p.returncode or not p.stdout.strip():
        error=p.stderr.decode(errors='replace').strip()
        safe=re.sub(r'https?://\S+', '[URL]', error, flags=re.I)
        print(f'yt-dlp exit {p.returncode} {safe[-2000:]!r}\n',end='',file=sys.stderr,flush=True)
        error=error.lower()
        if 'not a bot' in error or 'sign in to confirm' in error:
            raise VerificationRequired('YouTube yêu cầu xác minh máy chủ. Bạn có thể phát trong trình duyệt hoặc chọn máy Mac.')
        if 'video is unavailable' in error:
            raise ValueError('Video không khả dụng trên YouTube.')
        if '429' in error or '403' in error:
            raise ValueError('YouTube từ chối yêu cầu này. Hãy tải tệp âm thanh lên.')
        raise ValueError('Không đọc được video này. Thử video công khai dưới 10 phút hoặc tải tệp âm thanh lên.')
    return next(Path(folder).glob('audio.*')),json.loads(p.stdout.strip().splitlines()[-1])

def analyze(path, precise=False):
    rate=16000 if precise else 22050
    p = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-v','error','-protocol_whitelist','file',
        '-format_whitelist','wav,mp3,flac,ogg,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,aac,aiff',
        '-threads','1','-i',str(path),'-t','601','-ac','1','-ar',str(rate),'-f','f32le',str(path.parent/'decoded.raw')],capture_output=True,timeout=60)
    raw=path.parent/'decoded.raw'
    if p.returncode or not raw.exists() or not raw.stat().st_size:
        raise ValueError('Không đọc được tệp này. Thử tệp MP3, WAV hoặc M4A.')
    audio = np.memmap(raw,dtype=np.float32,mode='r')
    duration = len(audio)/rate
    if p.returncode or duration<.15 or duration>600:
        raise ValueError('Chọn bản thu dài tối đa 10 phút.')
    if precise:
        return piano.decode(piano.infer(audio),duration)
    # Two-second windows with 15 frames of context on either side.

    chunks = []
    for i in range(0,len(audio),142*256):
        left=i-15*256
        window=np.zeros(43844,dtype=np.float32)
        chunk=audio[max(0,left):left+43844]
        offset=max(0,-left)
        window[offset:offset+len(chunk)]=chunk
        out = model.run(['StatefulPartitionedCall:1','StatefulPartitionedCall:2'],{model.get_inputs()[0].name:window[None,:,None]})
        chunks.append([a[0,15:-15].copy() for a in out if a.shape[-1]==88])
    frames,onsets = np.concatenate(chunks,axis=1)
    notes=[]
    for k,f in enumerate(frames.T):
        o=onsets[:,k]
        peaks=np.where((o>.65)&(o>=np.r_[0,o[:-1]])&(o>np.r_[o[1:],0]))[0]
        for start,limit in zip(peaks,[*peaks[1:],len(f)]):
            end=start
            while end<limit and (end<start+3 or f[end]>.29):
                end+=1
            if end-start>=7 and start*256/22050<duration:
                notes.append([int(k+21),round(start*256/22050,3),round((end-start)*256/22050,3)])
    if not notes:
        raise ValueError('Không nghe rõ nốt nào. Thử bản thu chỉ có tiếng piano.')
    return sorted(notes,key=lambda n:n[1]),duration

class Handler(BaseHTTPRequestHandler):
    def local_bridge(self):
        return (not cloud and self.path=='/local-video'
                and self.headers.get('Origin')==public_origin
                and self.headers.get('Host')=='127.0.0.1:8765')

    def do_OPTIONS(self):
        if not self.local_bridge():
            return self.send_error(403)
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin',public_origin)
        self.send_header('Access-Control-Allow-Methods','POST')
        self.send_header('Access-Control-Allow-Headers','Content-Type, X-Keyfall')
        self.send_header('Access-Control-Allow-Private-Network','true')
        self.end_headers()

    def reply(self,data,status=200,kind='application/json'):
        body = json.dumps(data).encode() if kind=='application/json' else data
        self.send_response(status)
        if self.local_bridge():
            self.send_header('Access-Control-Allow-Origin',public_origin)
        self.send_header('Cache-Control','no-cache')
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/health':
            self.reply({'ok':True})
        elif path in {'/'+filename for filename in saved.values()}:
            self.reply((root/path[1:]).read_bytes(),kind='application/json; charset=utf-8')
        elif path in ('/osmd.js','/studio.js','/notation.js','/practice.js','/arrangement.js','/imports.js','/piano-worker.js'):
            self.reply((root/path[1:]).read_bytes(),kind='text/javascript; charset=utf-8')
        elif path=='/':
            self.reply((root/'index.html').read_bytes(),kind='text/html; charset=utf-8')
        else:
            self.send_error(404)

    def do_POST(self):
        if (self.path!='/analyze' and not (self.local_bridge() and self.headers.get('Content-Type')=='application/json')) or (not cloud and self.headers.get('Host') not in ('localhost:8765','127.0.0.1:8765')) or self.headers.get('X-Keyfall')!='1':
            return self.send_error(403)
        try:
            size=int(self.headers.get('Content-Length',0))
        except ValueError:
            return self.send_error(400)
        link=None
        if self.headers.get('Content-Type','').split(';')[0]=='application/json':
            if not 0<size<=8192:
                return self.reply({'error':'Dán đường dẫn YouTube hợp lệ.'},400)
            self.connection.settimeout(15)
            try:
                link=json.loads(self.rfile.read(size))['url']
                key=video_id(link)
            except (ValueError,TypeError,KeyError,AttributeError):
                return self.reply({'error':'Dán đường dẫn YouTube hợp lệ.'},400)
            if key in saved:
                return self.reply(json.loads((root/saved[key]).read_text()))
        if not lock.acquire(False):
            return self.reply({'error':'Máy chủ đang phân tích một bài khác. Thử lại sau một phút.'},409)
        try:
            self.connection.settimeout(45)
            if cloud:
                now=time.monotonic()
                recent[:]=[stamp for stamp in recent if stamp>now-600]
                if len(recent)>=12:
                    return self.reply({'error':'Máy chủ đã nhận quá nhiều bài. Thử lại sau vài phút.'},429)
                recent.append(now)
            if not 0<size<=100*1024**2:
                raise ValueError('Chọn tệp dưới 100 MB.')
            with tempfile.TemporaryDirectory() as folder:
                if link:
                    path,title=fetch(link,folder)
                else:
                    path=Path(folder)/'upload'
                    with path.open('wb') as out:
                        while size:
                            chunk=self.rfile.read(min(size,262144))
                            if not chunk:
                                raise ValueError('Tệp tải lên bị ngắt giữa chừng. Hãy thử lại.')
                            out.write(chunk)
                            size-=len(chunk)
                    title=''
                if not cloud and piano.MODEL.exists():
                    result=analyze(path,precise=True)
                    result['title']=title
                    self.reply(result)
                else:
                    notes,duration=analyze(path)
                    self.reply(dict(notes=notes,duration=duration,title=title,engine='basic'))
        except VerificationRequired as e:
            self.reply({'error':str(e),'code':'verification'},403)
        except subprocess.TimeoutExpired:
            self.reply({'error':'Quá thời gian xử lý. Hãy thử đoạn ngắn hơn.'},504)
        except ValueError as e:
            self.reply({'error':str(e)},400)
        except Exception:
            import traceback
            traceback.print_exc()
            self.reply({'error':'Phân tích không thành công. Thử một đoạn ngắn hơn.'},500)
        finally:
            lock.release()

if __name__=='__main__':
    ThreadingHTTPServer(('0.0.0.0' if cloud else '127.0.0.1',int(os.getenv('PORT','8765'))),Handler).serve_forever()
