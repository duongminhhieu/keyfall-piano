# Keyfall

On this Mac, double-click **Start Keyfall.command** to open the player. Leave its Terminal window open during practice. Press Control-C in that window to stop the server.

Paste a public YouTube video URL and click Analyze, or upload a recording you have permission to use. Choose a recording up to ten minutes and 100 MB. YouTube may block automated access. Solo piano works best. The application uses Spotify Basic Pitch locally, discards the temporary audio after analysis and plays the estimated notes with a synthesizer. The library includes the estimated notes from [Flower Dance](https://www.youtube.com/watch?v=3wh2SbSEmh0) and four practice arrangements. Other analyses stay in this tab until refresh.

Play each note when its bar reaches the keyboard. Teal represents pitches below middle C and purple represents middle C and higher. The hand buttons mute and hide each range. Change Split at to shift the boundary. Click Aa for note names. Use comma and period or Prev and Next chord to pause and play a group of notes. Attacks within 55 ms of the first note are grouped together. Click a key to hear its pitch.

Press Space to play, use the arrows to move five seconds, or drag the timeline. To repeat a passage, click Loop A–B at its start and Set B at its end. A third click clears the loop. The L key does the same thing.

## Install again with Python 3.13

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pip download --no-deps basic-pitch==0.4.0 -d .venv
.venv/bin/python test_keyfall.py
.venv/bin/python server.py
```

Open http://127.0.0.1:8765/ in a browser. For browser regression tests, install Playwright with .venv/bin/pip install playwright and run .venv/bin/python test_player.py with Google Chrome installed and the server running. The server is intended for local use only. The ONNX model is loaded directly from the Basic Pitch wheel. If YouTube changes its player, updating yt-dlp and yt-dlp-ejs together may help.

## Free hosting

Deploy render.yaml as a Render Blueprint from the private repository. The single Free Docker web service serves the whole app. Check /health, upload a small WAV, and test a public YouTube link other than Flower Dance (cached). YouTube may deny datacenter downloads. The server allows one analysis at a time and 12 attempts per 10 minutes across the group. Uploaded recordings go to the server for temporary processing. Do not deploy private recordings as library assets.

Optional Cloudflare Pages front end: connect the same repo, set build command to sh build-pages.sh, output directory dist, and KEYFALL_API to the HTTPS origin assigned by Render. The Pages function forwards POST /analyze. No secrets go in the static files. Rebuild Pages after changing the origin.

## When YouTube requires verification

Render cannot always fetch a video. The site has precomputed note data for 3wh2SbSEmh0 and Myx39SJ5uQs, with no audio files. For new videos, start the local app on the Mac and select Analyze on this Mac after a failed import. Only the deployed Keyfall origin can use the browser bridge at 127.0.0.1:8765/local-video. The local app processes the URL on your Mac and returns the notes to the browser. If the browser denies local access, open the local app directly.

For Chrome tab capture, select the YouTube tab with audio and play at normal speed. Audio is downmixed to mono 48 kHz PCM, with a single gain adjustment before preview. Only the reviewed WAV is sent when you click Send audio for analysis. Cancel discards it.
