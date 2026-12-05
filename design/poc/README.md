# Radio bynico.ch proof of concept

Static design prototype (HTML, CSS, vanilla JS, no build step). Not deployed, not part of the Vue app.

Open `index.html` in a browser (file or any static server).

- Home: radio display, "Sendung starten", "Zeitreise Podcast", six stations.
- Zeitreise Podcast: lanes timeline (Beruf, Ausbildung, Hobby), filter by lane, flip clock, photo and document placeholders.
- Auto mode speaks "Podcast Nummer N" plus the chapter clip, manual mode is silent.
- `shared/themes.js` is a test-only colour palette switcher (button at the bottom right). Remove it for the real implementation.

## Audio clips

Chapter clips (German only) are in `audio/de/`. The intro clips `pod1.mp3` to `pod24.mp3` are not generated yet, the browser voice is used as a fallback.

```
read -s ELEVENLABS_API_KEY; export ELEVENLABS_API_KEY
python3 tools/gen_audio.py --dry-run     # list clips, no network
python3 tools/gen_audio.py --lang de     # generate the missing clips
```

The key is read from the environment only and is never written to disk.
