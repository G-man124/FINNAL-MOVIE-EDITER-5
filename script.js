    const upload = document.getElementById('upload');
    const video = document.getElementById('sourceVideo');
    const canvas = document.getElementById('canvas');
    const ctx = canvas.getContext('2d');
    const track = document.getElementById('track');
    const playhead = document.getElementById('playhead');
    const timelineScroll = document.getElementById('timelineScroll');
    const status = document.getElementById('status');

    const PIXELS_PER_SEC = 45;
    let clips = [];
    let selectedClipId = null;
    let activeClipIndex = 0;
    let timelineTime = 0;
    let isPlaying = false;
    let isExporting = false;
    let lastFrameTime = 0;

    const controls = {
      speed: document.getElementById('speed'),
      volume: document.getElementById('volume'),
      brightness: document.getElementById('brightness'),
      contrast: document.getElementById('contrast'),
      saturate: document.getElementById('saturate'),
      overlayText: document.getElementById('overlayText'),
      textColor: document.getElementById('textColor'),
      textY: document.getElementById('textY')
    };

    function getTotalDuration() {
      return clips.reduce((sum, c) => sum + (c.end - c.start), 0);
    }

    function formatTime(sec) {
      const m = Math.floor(sec / 60).toString().padStart(2, '0');
      const s = (sec % 60).toFixed(1).padStart(4, '0');
      return `${m}:${s}`;
    }

    upload.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      video.src = URL.createObjectURL(file);
      video.load();
    });

    video.addEventListener('loadedmetadata', () => {
      canvas.width = video.videoWidth || 854;
      canvas.height = video.videoHeight || 480;
      clips = [{ id: Date.now(), name: 'Clip 1', start: 0, end: video.duration }];
      selectedClipId = clips[0].id;
      seekTimeline(0);
      renderTimeline();
      status.textContent = `Loaded ${canvas.width}x${canvas.height} (${video.duration.toFixed(1)}s)`;
      requestAnimationFrame(loop);
    });

    function renderTimeline() {
      track.innerHTML = '';
      const totalDur = getTotalDuration();
      track.style.width = Math.max(timelineScroll.clientWidth - 32, totalDur * PIXELS_PER_SEC + 40) + 'px';

      clips.forEach((clip, idx) => {
        const dur = clip.end - clip.start;
        const el = document.createElement('div');
        el.className = 'clip' + (clip.id === selectedClipId ? ' selected' : '');
        el.style.width = Math.max(28, dur * PIXELS_PER_SEC) + 'px';
        el.innerHTML = `<strong>${clip.name}</strong><span class="dur">${dur.toFixed(1)}s (${clip.start.toFixed(1)}-${clip.end.toFixed(1)})</span>`;
        el.addEventListener('mousedown', (e) => {
          selectedClipId = clip.id;
          renderTimeline();
        });
        track.appendChild(el);
      });
      updatePlayheadUI();
    }

    function updatePlayheadUI() {
      playhead.style.left = (16 + timelineTime * PIXELS_PER_SEC) + 'px';
      document.getElementById('timecode').textContent = `${formatTime(timelineTime)} / ${formatTime(getTotalDuration())}`;
    }

    function seekTimeline(targetTime) {
      const total = getTotalDuration();
      timelineTime = Math.max(0, Math.min(targetTime, total));
      let acc = 0;

      for (let i = 0; i < clips.length; i++) {
        const dur = clips[i].end - clips[i].start;
        if (timelineTime <= acc + dur || i === clips.length - 1) {
          activeClipIndex = i;
          const offset = Math.max(0, Math.min(dur, timelineTime - acc));
          video.currentTime = clips[i].start + offset;
          break;
        }
        acc += dur;
      }
      updatePlayheadUI();
      drawFrame();
    }

    function drawFrame() {
      if (video.readyState < 2) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.filter = `brightness(${controls.brightness.value}%) contrast(${controls.contrast.value}%) saturate(${controls.saturate.value}%)`;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';

      if (controls.overlayText.value.trim() !== '') {
        const fontSize = Math.max(24, Math.round(canvas.height * 0.06));
        ctx.font = `bold ${fontSize}px -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.12));
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.fillStyle = controls.textColor.value;
        const x = canvas.width / 2;
        const y = (canvas.height * parseInt(controls.textY.value, 10)) / 100;
        ctx.strokeText(controls.overlayText.value, x, y);
        ctx.fillText(controls.overlayText.value, x, y);
      }
    }
    function loop(now) {
      if (!lastFrameTime) lastFrameTime = now;
      const dt = (now - lastFrameTime) / 1000;
      lastFrameTime = now;

      if (isPlaying && clips.length > 0) {
        const speed = parseFloat(controls.speed.value);
        video.playbackRate = speed;
        video.volume = parseFloat(controls.volume.value);

        const currentClip = clips[activeClipIndex];
        let priorDur = 0;
        for (let i = 0; i < activeClipIndex; i++) priorDur += (clips[i].end - clips[i].start);

        timelineTime = priorDur + (video.currentTime - currentClip.start);

        if (video.currentTime >= currentClip.end - 0.03) {
          if (activeClipIndex + 1 < clips.length) {
            activeClipIndex++;
            video.currentTime = clips[activeClipIndex].start;
          } else {
            isPlaying = false;
            video.pause();
            document.getElementById('playBtn').textContent = 'Play';
            if (isExporting) finishExport();
          }
        }
        updatePlayheadUI();
      }
      drawFrame();
      requestAnimationFrame(loop);
    }

    // Timeline Scrubbing (Click & Drag like Final Cut Pro / iMovie)
    let isScrubbing = false;
    function scrubFromMouse(e) {
      const rect = timelineScroll.getBoundingClientRect();
      const clickX = e.clientX - rect.left + timelineScroll.scrollLeft - 16;
      seekTimeline(clickX / PIXELS_PER_SEC);
    }
    timelineScroll.addEventListener('mousedown', (e) => {
      if (e.target.closest('.clip')) {
        scrubFromMouse(e);
      } else {
        isScrubbing = true;
        scrubFromMouse(e);
      }
    });
    window.addEventListener('mousemove', (e) => { if (isScrubbing) scrubFromMouse(e); });
    window.addEventListener('mouseup', () => { isScrubbing = false; });

    // Blade / Split Tool
    function splitAtPlayhead() {
      if (clips.length === 0) return;
      let acc = 0;
      for (let i = 0; i < clips.length; i++) {
        const dur = clips[i].end - clips[i].start;
        if (timelineTime > acc + 0.15 && timelineTime < acc + dur - 0.15) {
          const splitPoint = clips[i].start + (timelineTime - acc);
          const firstHalf = { ...clips[i], end: splitPoint };
          const secondHalf = { id: Date.now() + Math.random(), name: `Clip ${clips.length + 1}`, start: splitPoint, end: clips[i].end };
          clips.splice(i, 1, firstHalf, secondHalf);
          selectedClipId = secondHalf.id;
          renderTimeline();
          status.textContent = `Split into ${clips.length} clips.`;
          return;
        }
        acc += dur;
      }
      status.textContent = 'Move playhead inside a clip to split.';
    }

    document.getElementById('splitBtn').addEventListener('click', splitAtPlayhead);
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'b') splitAtPlayhead();
      if (e.code === 'Space') { e.preventDefault(); document.getElementById('playBtn').click(); }
    });

    // Reorder & Delete Clips
    document.getElementById('moveLeftBtn').addEventListener('click', () => {
      const idx = clips.findIndex(c => c.id === selectedClipId);
      if (idx > 0) {
        [clips[idx - 1], clips[idx]] = [clips[idx], clips[idx - 1]];
        renderTimeline();
      }
    });

    document.getElementById('moveRightBtn').addEventListener('click', () => {
      const idx = clips.findIndex(c => c.id === selectedClipId);
      if (idx >= 0 && idx < clips.length - 1) {
        [clips[idx + 1], clips[idx]] = [clips[idx], clips[idx + 1]];
        renderTimeline();
      }
    });

    document.getElementById('deleteClipBtn').addEventListener('click', () => {
      if (clips.length <= 1) { status.textContent = 'Cannot delete the last remaining clip.'; return; }
      const idx = clips.findIndex(c => c.id === selectedClipId);
      if (idx >= 0) {
        clips.splice(idx, 1);
        selectedClipId = clips[Math.max(0, idx - 1)].id;
        seekTimeline(0);
        renderTimeline();
        status.textContent = 'Clip deleted.';
      }
    });

    // Transport & Inspector Events
    document.getElementById('playBtn').addEventListener('click', () => {
      if (!video.src) return;
      if (!isPlaying) {
        if (timelineTime >= getTotalDuration() - 0.05) seekTimeline(0);
        isPlaying = true;
        video.play();
        document.getElementById('playBtn').textContent = 'Pause';
      } else {
        isPlaying = false;
        video.pause();
        document.getElementById('playBtn').textContent = 'Play';
      }
    });

    document.getElementById('toStartBtn').addEventListener('click', () => seekTimeline(0));
    document.getElementById('stepBackBtn').addEventListener('click', () => seekTimeline(timelineTime - 1));
    document.getElementById('stepFwdBtn').addEventListener('click', () => seekTimeline(timelineTime + 1));

    Object.entries(controls).forEach(([key, el]) => {
      el.addEventListener('input', () => {
        document.getElementById('speedVal').textContent = `${parseFloat(controls.speed.value).toFixed(2)}x`;
        document.getElementById('volVal').textContent = `${Math.round(controls.volume.value * 100)}%`;
        document.getElementById('brightVal').textContent = `${controls.brightness.value}%`;
        document.getElementById('contrastVal').textContent = `${controls.contrast.value}%`;
        document.getElementById('satVal').textContent = `${controls.saturate.value}%`;
        document.getElementById('textYVal').textContent = `${controls.textY.value}%`;
        drawFrame();
      });
    });

    document.getElementById('resetBtn').addEventListener('click', () => {
      controls.speed.value = 1.0;
      controls.volume.value = 1.0;
      controls.brightness.value = 100;
      controls.contrast.value = 100;
      controls.saturate.value = 100;
      controls.overlayText.value = '';
      controls.speed.dispatchEvent(new Event('input'));
    });

    // Export Full Timeline Sequence with Audio
    let activeRecorder = null;
    let recordedChunks = [];

    function finishExport() {
      if (activeRecorder && activeRecorder.state !== 'inactive') activeRecorder.stop();
      isExporting = false;
    }

    document.getElementById('exportBtn').addEventListener('click', () => {
      if (!video.src || isExporting || clips.length === 0) return;
      isExporting = true;
      seekTimeline(0);
      status.textContent = 'Rendering timeline in real time... Do not switch tabs.';

      const canvasStream = canvas.captureStream(30);
      const tracks = [...canvasStream.getVideoTracks()];

      if (video.captureStream) {
        const videoStream = video.captureStream();
        tracks.push(...videoStream.getAudioTracks());
      }

      const combinedStream = new MediaStream(tracks);
      activeRecorder = new MediaRecorder(combinedStream, { mimeType: 'video/webm' });
      recordedChunks = [];

      activeRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
      activeRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'StudioCut-Movie.webm';
        a.click();
        status.textContent = 'Export finished! Saved StudioCut-Movie.webm';
      };

      activeRecorder.start();
      isPlaying = true;
      video.play();
      document.getElementById('playBtn').textContent = 'Pause';
    });
