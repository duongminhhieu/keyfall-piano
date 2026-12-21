# Keyfall

Open **Start Keyfall.command** on this Mac. Leave Terminal open during practice and press Control-C there to stop the server. The public player runs at https://keyfall-piano.onrender.com/.

## Playing

- **Phân tay → Tự động** follows adjacent chord positions. Select a pitch to force a static split. Teal means left and purple means right. The colored readouts show keys to hold, independent of pedal resonance.
- **Vừa tay** allows up to four keys spanning twelve semitones per hand. **Dễ** allows two spanning nine semitones. Reduced arrangements can shorten holds, omit notes or align slightly staggered attacks. **Đủ nốt AI** retains the original estimates, including possible stretches. None of these modes is a guarantee of fingering, reach or accuracy.
- The gold pedal strip shows the next 5.1 seconds. The white line marks now. Press the sustain pedal during gold spans and release in the gaps. The countdown accounts for playback speed. Click Pedal to disable guidance and simulated sustain. **Pedal AI** uses estimates from the audio. **Pedal gợi ý** suggests changes based on bass movements and rests.
- Space toggles playback. Arrows seek by five seconds. Comma and period step by chord. Press L for the start and end of a loop, then again to clear it. **Sửa nốt** lets you audition, change, add or remove pitches at the nearest onset. Changes last for this tab session. **Khôi phục bài** restores the source.
- The included exercises and the three saved transcriptions are available in the library. The transcriptions correspond to YouTube IDs 3wh2SbSEmh0, Myx39SJ5uQs and SDlGRhAXAYw. They contain estimated performance data, not source recordings.

## Import

Use recordings you have permission to process, up to 10 minutes and 100 MB. Playlist parameters are ignored. Render can be blocked by YouTube. A public URL does not guarantee access.

1. **Tự động** checks saved scores, then asks the server. If YouTube requires verification, use the embedded player on desktop Chrome or open YouTube in another tab. Select the tab playing the music, enable tab audio and record at 1×. When the embedded player is in use, choose the current Keyfall tab. Review before processing. Discard clips containing ads.
2. **Máy Mac** sends the video URL to the local Keyfall service at 127.0.0.1:8765 after you start it. Only the deployed Keyfall origin is allowed through the browser bridge. If network permissions block the bridge, open the local app directly.
3. **Trình duyệt** starts the embedded player without a Render download attempt. This requires browser capture permission and a video that can be played in the selected tab. Some videos disallow embedding.
4. On the public site **Piano AI** applies to files and recorded clips. It downloads about 165 MB initially, verifies model integrity and processes the audio on device. It can take longer than real time. The model is cached when storage permits. Without this option, the server processes temporary audio with Basic Pitch and removes it after analysis. Local installations use the piano model when installed.

## Install with Python 3.13

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pip download --no-deps basic-pitch==0.4.0 -d .venv
# Optional for precise local piano and pedal recognition
curl -fLsS https://huggingface.co/stelee/piano-transcription-onnx/resolve/24c14424609da2cc2c4b16d051365904327dd242/piano_crnn.onnx -o .venv/piano_crnn.onnx
.venv/bin/python test_keyfall.py
node test_arrangement.js
.venv/bin/python server.py
```

For the Chrome test install Playwright in the environment and run .venv/bin/python test_player.py with the server running. KEYFALL_TEST can select a different test origin. Run the tests on a suitable workstation, not on a production instance during peak usage.

## Hosting

Use render.yaml with the private GitHub repo. The Free Docker instance serves the player, the saved scores, and the Basic Pitch service. Verify /health. The service limits new analysis to one at a time and 12 attempts per ten minutes. Saved scores do not count. The large piano model stays out of Docker. Deploy manually after pushing to main.

Optional Cloudflare Pages front end: run sh build-pages.sh, publish dist and set KEYFALL_API to the HTTPS Render origin. The Pages function forwards POST /analyze. The local Mac bridge only supports the original Render site.

## Attribution

The advanced engine uses Qiuqiang Kong et al., [High-resolution Piano Transcription with Pedals](https://arxiv.org/abs/2010.01815), [original checkpoint](https://doi.org/10.5281/zenodo.4034264), [ONNX conversion by stelee](https://huggingface.co/stelee/piano-transcription-onnx). Keyfall decodes the model outputs into note and pedal estimates with its own postprocessing and practice arrangements. The browser uses ONNX Runtime Web 1.22.0 via jsDelivr. The light engine loads [Spotify Basic Pitch](https://github.com/spotify/basic-pitch) from its wheel.
