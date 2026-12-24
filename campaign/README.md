# The red balloon

An original 30-second NearTalk film. The phone screens in this directory came from three Android test emulators running the app with mobile data and Wi-Fi disabled. The test conversations and nicknames are fictional. The devices, graphics, lettering and balloon are composited in code. The instrumental track is synthesized from scratch by score.py. No third-party footage, music or brand assets are needed.

From the repository root, with Python 3, Pillow, NumPy, FFmpeg with libx264 and the macOS Helvetica Neue font (or NEAR_FONT set to a local bold TrueType file), run the commands below. A different font may change text width. Inspect the preview before exporting.

```sh
python3 -B campaign/render.py preview
python3 -B campaign/render.py
ffmpeg -y -i artifacts/NearTalk-30s.mp4 -vf scale=1280:-2 -c:v libx264 -preset medium -crf 22 -c:a aac -b:a 160k -movflags +faststart website/NearTalk.mp4
```

The master is a 1920 × 1080 H.264 MP4 with stereo AAC. The website uses a smaller version with a poster and English captions. The Android APK and offline web bundle exclude the video.
