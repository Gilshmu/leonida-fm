(() => {
  'use strict';

  const STATIONS = window.GTA6_STATIONS || [];
  const STORAGE_KEYS = {
    station: 'leonida_fm_station',
    volume: 'leonida_fm_volume',
    favorites: 'leonida_fm_favorites',
    sfx: 'leonida_fm_sfx',
    presets: 'leonida_fm_presets',
    driveVoice: 'leonida_fm_drive_voice'
  };

  const DEFAULT_PRESETS = [
    'vice-city-fm',
    'flash-fm',
    'v-rock',
    'vcrr',
    'back-country',
    'circoloco'
  ];

  const I18N = {
    en: {
      subtitle: '24/7 GTA 6 Radio Network',
      wheel: 'Wheel',
      offlineFiles: 'Offline Audio',
      nowPlaying: 'NOW ON AIR',
      tuneIn: 'Tune In Live',
      pause: 'Radio Off',
      stationTracklist: 'Station Schedule & Tracklist',
      allStations: 'All 25 Stations',
      searchPlaceholder: 'Search stations, genres, or songs...',
      keyPlay: 'Radio On/Off',
      keySwitch: 'Switch Station',
      keyWheel: 'Radio Wheel',
      keyMute: 'Mute',
      footerNote: 'Zero backend. Runs locally or on GitHub Pages.',
      wheelHint: 'Click a station or scroll to tune',
      offlineTitle: 'Offline Audio Library',
      offlineDesc: 'Attach local MP3, M4A, OGG, or WAV files to any station. Files stay in your browser and play with no internet connection.',
      clearOffline: 'Remove All Local Files',
      done: 'Done',
      allCat: 'All',
      favCat: 'Favorites',
      offlineCat: 'Offline Ready',
      upNext: 'Up next:',
      talkBroadcast: 'Live Leonida Talk Broadcast',
      tracksCount: (n) => `${n} tracks`,
      stationsLive: (n) => `${n} live`,
      sourceStream: '24/7 STREAM',
      sourceLocal: 'OFFLINE LOCAL',
      liveBadge: '24/7 LIVE',
      offlineBadge: 'OFFLINE MODE',
      attachFile: 'Attach Audio',
      replaceFile: 'Replace',
      removeFile: 'Remove',
      noLocalFile: 'Uses YouTube 24/7 stream',
      fileProtocolNotice: 'You opened this file directly from disk. Run start.bat (or host on GitHub Pages) to stream from YouTube, or attach local audio files in Offline Audio.',
      offlineNotice: 'No internet connection detected. Stations with attached local audio files still play normally.',
      ytErrorNotice: 'This stream could not load right now. Try switching stations or attach a local audio file for offline playback.',
      pressPlayPrompt: 'Press Tune In to join the live 24/7 broadcast',
      driveMode: 'Car Mode',
      screenAwake: 'SCREEN AWAKE',
      voiceAnnounce: 'Voice Readout',
      exitCarMode: 'All Stations',
      prev: 'PREV',
      next: 'NEXT',
      swipeHint: 'Swipe left or right anywhere, or use steering wheel controls',
      presetsTitle: 'CAR PRESETS',
      presetsTip: 'Tap to switch, hold to save current station',
      presetSaved: (name, num) => `Saved ${name} to Preset ${num}`,
      disclaimer: 'Unofficial non-commercial fan project. Not affiliated with or endorsed by Rockstar Games or Take-Two Interactive. All music, streams, and trademarks belong to their respective owners.'
    }
  };

  // IndexedDB wrapper for 100% offline local audio files
  const OfflineDB = {
    dbPromise: null,
    open() {
      if (this.dbPromise) return this.dbPromise;
      this.dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('leonida-fm-offline-db', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('files')) {
            db.createObjectStore('files', { keyPath: 'stationId' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return this.dbPromise;
    },
    async getAllMeta() {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readonly');
        const req = tx.objectStore('files').getAll();
        req.onsuccess = () => {
          const map = {};
          for (const item of req.result || []) {
            map[item.stationId] = { name: item.name, size: item.size };
          }
          resolve(map);
        };
        req.onerror = () => reject(req.error);
      });
    },
    async getFile(stationId) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readonly');
        const req = tx.objectStore('files').get(stationId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    },
    async saveFile(stationId, file) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put({
          stationId,
          name: file.name,
          size: file.size,
          type: file.type,
          blob: file
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async deleteFile(stationId) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').delete(stationId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async clearAll() {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  };

  // App State
  const state = {
    activeId: localStorage.getItem(STORAGE_KEYS.station) || (STATIONS[0]?.id || ''),
    volume: Number(localStorage.getItem(STORAGE_KEYS.volume) ?? 80),
    muted: false,
    sfxEnabled: localStorage.getItem(STORAGE_KEYS.sfx) !== '0',
    favorites: new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || '[]')),
    presets: JSON.parse(localStorage.getItem(STORAGE_KEYS.presets) || 'null') || [...DEFAULT_PRESETS],
    driveMode: false,
    driveVoice: localStorage.getItem(STORAGE_KEYS.driveVoice) !== '0',
    wakeLock: null,
    localFiles: {},
    category: 'ALL',
    search: '',
    isPlaying: false,
    activeEngine: null, // 'yt' | 'local'
    ytReady: false,
    ytPlayer: null,
    pendingPlay: false,
    localObjectUrl: null,
    audioCtx: null
  };

  // DOM References
  const $ = (id) => document.getElementById(id);
  const dom = {
    localAudio: $('localAudio'),
    ytHost: $('ytHost'),
    connectionPill: $('connectionPill'),
    connectionLabel: $('connectionLabel'),
    stationArt: $('stationArt'),
    stationThumb: $('stationThumb'),
    tuningStatic: $('tuningStatic'),
    activeFreq: $('activeFreq'),
    activeGenre: $('activeGenre'),
    activeSource: $('activeSource'),
    activeName: $('activeName'),
    nowTrack: $('nowTrack'),
    nextTrack: $('nextTrack'),
    visualizer: $('visualizer'),
    clockCurrent: $('clockCurrent'),
    clockTotal: $('clockTotal'),
    progressFill: $('progressFill'),
    btnPrev: $('btnPrev'),
    btnPlay: $('btnPlay'),
    iconPlay: $('iconPlay'),
    iconPause: $('iconPause'),
    playBtnText: $('playBtnText'),
    btnNext: $('btnNext'),
    btnFav: $('btnFav'),
    btnResync: $('btnResync'),
    btnMute: $('btnMute'),
    volumeSlider: $('volumeSlider'),
    volumeVal: $('volumeVal'),
    noticeBanner: $('noticeBanner'),
    btnTracklist: $('btnTracklist'),
    tracklistCount: $('tracklistCount'),
    tracklistBody: $('tracklistBody'),
    tracklistUl: $('tracklistUl'),
    dirCount: $('dirCount'),
    searchInput: $('searchInput'),
    categoryPills: $('categoryPills'),
    stationGrid: $('stationGrid'),
    btnWheel: $('btnWheel'),
    wheelModal: $('wheelModal'),
    btnCloseWheel: $('btnCloseWheel'),
    wheelRing: $('wheelRing'),
    wheelCenterFreq: $('wheelCenterFreq'),
    wheelCenterName: $('wheelCenterName'),
    wheelCenterGenre: $('wheelCenterGenre'),
    wheelCenterTrack: $('wheelCenterTrack'),
    btnOfflineMgr: $('btnOfflineMgr'),
    offlineModal: $('offlineModal'),
    btnCloseOffline: $('btnCloseOffline'),
    btnDoneOffline: $('btnDoneOffline'),
    btnClearOffline: $('btnClearOffline'),
    offlineList: $('offlineList'),
    btnSfx: $('btnSfx'),
    btnDriveMode: $('btnDriveMode'),
    driveOverlay: $('driveOverlay'),
    driveSwipeArea: $('driveSwipeArea'),
    driveWakeBadge: $('driveWakeBadge'),
    btnDriveVoice: $('btnDriveVoice'),
    btnExitDrive: $('btnExitDrive'),
    btnDrivePrev: $('btnDrivePrev'),
    btnDriveNext: $('btnDriveNext'),
    driveFreq: $('driveFreq'),
    driveStation: $('driveStation'),
    driveGenre: $('driveGenre'),
    driveTrack: $('driveTrack'),
    btnDrivePlay: $('btnDrivePlay'),
    driveIconPlay: $('driveIconPlay'),
    driveIconPause: $('driveIconPause'),
    drivePlayText: $('drivePlayText'),
    drivePresetTip: $('drivePresetTip'),
    drivePresetsGrid: $('drivePresetsGrid')
  };

  function t(key, ...args) {
    const val = I18N.en[key];
    return typeof val === 'function' ? val(...args) : (val || key);
  }

  function getStation(id = state.activeId) {
    return STATIONS.find((s) => s.id === id) || STATIONS[0];
  }

  function getLiveSeconds(station, customDuration) {
    const dur = Math.max(1, Math.floor(customDuration || station.duration || 3600));
    const nowSec = Math.floor(Date.now() / 1000);
    return (nowSec + (station.offsetSeed || 0)) % dur;
  }

  function formatTime(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }

  function getCurrentTrackInfo(station, sec) {
    const tracks = station.tracks || [];
    if (!tracks.length) {
      return { current: t('talkBroadcast'), next: '', index: -1 };
    }
    let idx = 0;
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i].t <= sec) idx = i;
      else break;
    }
    const nextIdx = (idx + 1) % tracks.length;
    return {
      current: tracks[idx].title,
      next: tracks.length > 1 ? `${t('upNext')} ${tracks[nextIdx].title}` : '',
      index: idx
    };
  }

  // Web Audio API FM Tuning Static Burst
  function playTuningStatic() {
    if (!state.sfxEnabled || state.muted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

      const ctx = state.audioCtx;
      const duration = 0.24;
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.35;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + duration);
      filter.Q.value = 1.4;

      const gain = ctx.createGain();
      const vol = (state.volume / 100) * 0.25;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch {
      // AudioContext blocked before gesture
    }

    dom.tuningStatic.classList.add('active');
    setTimeout(() => dom.tuningStatic.classList.remove('active'), 230);
  }

  function showNotice(msg) {
    if (!msg) {
      dom.noticeBanner.hidden = true;
      dom.noticeBanner.textContent = '';
      return;
    }
    dom.noticeBanner.textContent = msg;
    dom.noticeBanner.hidden = false;
  }

  // Theme & Active Deck UI
  function applyStationTheme(station) {
    document.documentElement.style.setProperty('--accent', station.accent);
    document.documentElement.style.setProperty('--accent2', station.accent2);
  }

  function updateDeckMeta() {
    const station = getStation();
    if (!station) return;
    applyStationTheme(station);

    const hasLocal = Boolean(state.localFiles[station.id]);
    dom.ytHost.classList.toggle('hidden-local', hasLocal || !navigator.onLine);
    dom.activeFreq.textContent = station.freq;
    dom.activeGenre.textContent = station.genre;
    dom.activeName.textContent = station.name;
    dom.activeSource.textContent = hasLocal ? t('sourceLocal') : t('sourceStream');
    dom.activeSource.classList.toggle('local', hasLocal);

    dom.stationThumb.src = `https://i.ytimg.com/vi/${station.ytId}/hqdefault.jpg`;
    dom.stationThumb.alt = station.name;
    dom.btnFav.classList.toggle('fav-active', state.favorites.has(station.id));
    dom.clockTotal.textContent = formatTime(station.duration);

    renderTracklist(station);
    updateClockUI();
    updateDriveUI();
  }

  function renderTracklist(station) {
    const tracks = station.tracks || [];
    dom.tracklistCount.textContent = tracks.length ? t('tracksCount', tracks.length) : t('talkBroadcast');
    dom.tracklistUl.innerHTML = '';
    if (!tracks.length) {
      const li = document.createElement('li');
      li.textContent = t('talkBroadcast');
      dom.tracklistUl.appendChild(li);
      return;
    }
    const frag = document.createDocumentFragment();
    tracks.forEach((tr, idx) => {
      const li = document.createElement('li');
      li.dataset.idx = String(idx);
      const timeSpan = document.createElement('span');
      timeSpan.className = 'track-time';
      timeSpan.textContent = formatTime(tr.t);
      const nameSpan = document.createElement('span');
      nameSpan.textContent = tr.title;
      li.append(timeSpan, nameSpan);
      frag.appendChild(li);
    });
    dom.tracklistUl.appendChild(frag);
  }

  function updateClockUI() {
    const station = getStation();
    if (!station) return;

    const sec = getLiveSeconds(station);
    const pct = Math.min(100, (sec / Math.max(1, station.duration)) * 100);
    dom.clockCurrent.textContent = formatTime(sec);
    dom.progressFill.style.width = `${pct}%`;

    const info = getCurrentTrackInfo(station, sec);
    dom.nowTrack.textContent = state.isPlaying ? info.current : (info.current || t('pressPlayPrompt'));
    dom.nextTrack.textContent = info.next;
    dom.driveTrack.textContent = info.current || t('pressPlayPrompt');
    updateMediaSessionMetadata(station, info.current);

    // Highlight current track in tracklist
    const items = dom.tracklistUl.children;
    for (let i = 0; i < items.length; i++) {
      items[i].classList.toggle('current', i === info.index);
    }

    // Update live "now playing" subtitle on visible station cards
    const cards = dom.stationGrid.querySelectorAll('.station-card');
    cards.forEach((card) => {
      const st = getStation(card.dataset.id);
      if (!st) return;
      const cardSec = getLiveSeconds(st);
      const cardInfo = getCurrentTrackInfo(st, cardSec);
      const nowEl = card.querySelector('.card-now');
      if (nowEl) nowEl.textContent = cardInfo.current;
    });
  }

  function updatePlayButtonUI() {
    dom.iconPlay.hidden = state.isPlaying;
    dom.iconPause.hidden = !state.isPlaying;
    dom.playBtnText.textContent = state.isPlaying ? t('pause') : t('tuneIn');
    dom.visualizer.classList.toggle('active', state.isPlaying);
    dom.stationArt.classList.toggle('playing', state.isPlaying);

    dom.driveIconPlay.hidden = state.isPlaying;
    dom.driveIconPause.hidden = !state.isPlaying;
    dom.drivePlayText.textContent = state.isPlaying ? t('pause') : t('tuneIn');
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
    }
  }

  // Driving Mode Helpers: Haptics, Voice Readout, Wake Lock, Media Session, Presets
  function hapticTap(ms = 22) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch {}
    }
  }

  function announceStation(station) {
    if (!state.driveMode || !state.driveVoice || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(station.name);
      utter.lang = 'en-US';
      utter.rate = 1.08;
      utter.volume = Math.min(1, Math.max(0.35, state.volume / 100));
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      dom.driveWakeBadge.hidden = false;
      state.wakeLock.addEventListener('release', () => {
        dom.driveWakeBadge.hidden = true;
      });
    } catch {
      dom.driveWakeBadge.hidden = true;
    }
  }

  async function releaseWakeLock() {
    if (state.wakeLock) {
      try { await state.wakeLock.release(); } catch {}
      state.wakeLock = null;
    }
    dom.driveWakeBadge.hidden = true;
  }

  let lastMediaKey = '';
  function updateMediaSessionMetadata(station, trackTitle) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const key = `${station.id}|${trackTitle}`;
    if (key === lastMediaKey) return;
    lastMediaKey = key;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: trackTitle || station.name,
        artist: `${station.name} (${station.freq})`,
        album: 'LEONIDA FM - GTA 6 24/7 Radio',
        artwork: [
          { src: `https://i.ytimg.com/vi/${station.ytId}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }
        ]
      });
    } catch {}
  }

  function setupMediaSessionHandlers() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (!state.isPlaying) togglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (state.isPlaying) togglePlay();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        switchRelative(-1);
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        switchRelative(1);
      });
    } catch {}
  }

  function updateDriveUI() {
    const station = getStation();
    if (!station) return;
    dom.driveFreq.textContent = station.freq;
    dom.driveStation.textContent = station.name;
    dom.driveGenre.textContent = station.genre;
    renderDrivePresets();
  }

  function renderDrivePresets() {
    dom.drivePresetsGrid.innerHTML = '';
    const frag = document.createDocumentFragment();

    state.presets.slice(0, 6).forEach((stationId, idx) => {
      const st = getStation(stationId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn' + (st.id === state.activeId ? ' active' : '');
      btn.style.setProperty('--preset-accent', st.accent);

      const num = document.createElement('span');
      num.className = 'preset-num';
      num.textContent = String(idx + 1);

      const name = document.createElement('span');
      name.className = 'preset-name';
      name.textContent = st.name;

      btn.append(num, name);

      // Tap to switch, long-press (650ms) to save current station into this preset slot
      let holdTimer = null;
      let didHold = false;

      btn.addEventListener('pointerdown', () => {
        didHold = false;
        holdTimer = setTimeout(() => {
          didHold = true;
          const current = getStation();
          state.presets[idx] = current.id;
          localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(state.presets));
          hapticTap(50);
          renderDrivePresets();
          dom.drivePresetTip.textContent = t('presetSaved', current.name, idx + 1);
          setTimeout(() => {
            dom.drivePresetTip.textContent = t('presetsTip');
          }, 2600);
        }, 650);
      });

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };
      btn.addEventListener('pointerup', cancelHold);
      btn.addEventListener('pointerleave', cancelHold);
      btn.addEventListener('pointercancel', cancelHold);

      btn.addEventListener('click', () => {
        if (didHold) return;
        hapticTap(20);
        tuneToStation(st.id, true);
      });

      frag.appendChild(btn);
    });

    dom.drivePresetsGrid.appendChild(frag);
  }

  function openDriveMode() {
    state.driveMode = true;
    dom.driveOverlay.hidden = false;
    dom.btnDriveVoice.setAttribute('aria-pressed', String(state.driveVoice));
    updateDriveUI();
    updatePlayButtonUI();
    requestWakeLock();
  }

  function closeDriveMode() {
    state.driveMode = false;
    dom.driveOverlay.hidden = true;
    releaseWakeLock();
  }

  // Dual Audio Engine: Local IndexedDB Audio OR YouTube 24/7 Stream
  function stopBothEngines() {
    dom.localAudio.pause();
    if (state.ytPlayer && state.ytReady && typeof state.ytPlayer.pauseVideo === 'function') {
      try { state.ytPlayer.pauseVideo(); } catch {}
    }
  }

  function applyVolume() {
    const effective = state.muted ? 0 : state.volume;
    dom.localAudio.volume = effective / 100;
    if (state.ytPlayer && state.ytReady && typeof state.ytPlayer.setVolume === 'function') {
      try {
        if (effective === 0) state.ytPlayer.mute();
        else {
          state.ytPlayer.unMute();
          state.ytPlayer.setVolume(effective);
        }
      } catch {}
    }
    dom.volumeVal.textContent = `${effective}%`;
  }

  async function tuneToStation(stationId, autoPlay = true) {
    const station = getStation(stationId);
    if (!station) return;

    const changed = state.activeId !== station.id;
    state.activeId = station.id;
    localStorage.setItem(STORAGE_KEYS.station, station.id);
    showNotice('');

    if (changed) {
      playTuningStatic();
      hapticTap(20);
      announceStation(station);
    }
    updateDeckMeta();
    renderStationGrid();

    if (!autoPlay) return;

    stopBothEngines();
    state.isPlaying = true;
    updatePlayButtonUI();

    const localRecord = await OfflineDB.getFile(station.id);
    if (localRecord && localRecord.blob) {
      // 100% True Offline Playback
      state.activeEngine = 'local';
      if (state.localObjectUrl) URL.revokeObjectURL(state.localObjectUrl);
      state.localObjectUrl = URL.createObjectURL(localRecord.blob);
      dom.localAudio.src = state.localObjectUrl;
      dom.localAudio.onloadedmetadata = () => {
        const dur = isFinite(dom.localAudio.duration) && dom.localAudio.duration > 1
          ? dom.localAudio.duration
          : station.duration;
        dom.localAudio.currentTime = getLiveSeconds(station, dur);
        applyVolume();
        dom.localAudio.play().catch(() => {
          state.isPlaying = false;
          updatePlayButtonUI();
        });
      };
      dom.localAudio.onended = () => {
        dom.localAudio.currentTime = 0;
        dom.localAudio.play().catch(() => {});
      };
      return;
    }

    // Online YouTube 24/7 Stream
    if (!navigator.onLine) {
      state.isPlaying = false;
      updatePlayButtonUI();
      showNotice(t('offlineNotice'));
      return;
    }

    if (window.location.protocol === 'file:') {
      showNotice(t('fileProtocolNotice'));
    }

    state.activeEngine = 'yt';
    const startSec = getLiveSeconds(station);
    if (state.ytReady && state.ytPlayer) {
      state.ytPlayer.loadVideoById({
        videoId: station.ytId,
        startSeconds: startSec
      });
      applyVolume();
    } else {
      state.pendingPlay = true;
      loadYouTubeAPI();
    }
  }

  function togglePlay() {
    if (state.isPlaying) {
      state.isPlaying = false;
      stopBothEngines();
      updatePlayButtonUI();
    } else {
      tuneToStation(state.activeId, true);
    }
  }

  function switchRelative(delta) {
    const idx = STATIONS.findIndex((s) => s.id === state.activeId);
    const nextIdx = (idx + delta + STATIONS.length) % STATIONS.length;
    tuneToStation(STATIONS[nextIdx].id, true);
  }

  // YouTube IFrame API Loader
  let ytScriptRequested = false;
  function loadYouTubeAPI() {
    if (ytScriptRequested || !navigator.onLine) return;
    ytScriptRequested = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }

  window.onYouTubeIframeAPIReady = () => {
    const station = getStation();
    state.ytPlayer = new YT.Player('ytPlayer', {
      height: '100%',
      width: '100%',
      videoId: station.ytId,
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin === 'null' ? undefined : window.location.origin
      },
      events: {
        onReady: () => {
          state.ytReady = true;
          applyVolume();
          if (state.pendingPlay && state.activeEngine === 'yt') {
            state.pendingPlay = false;
            const st = getStation();
            state.ytPlayer.loadVideoById({
              videoId: st.ytId,
              startSeconds: getLiveSeconds(st)
            });
          }
        },
        onStateChange: (ev) => {
          if (state.activeEngine !== 'yt') return;
          if (ev.data === YT.PlayerState.ENDED) {
            // Continuous 24/7 loop
            state.ytPlayer.seekTo(0, true);
            state.ytPlayer.playVideo();
          }
        },
        onError: () => {
          if (state.activeEngine === 'yt' && state.isPlaying) {
            showNotice(t('ytErrorNotice'));
          }
        }
      }
    });
  };

  // Directory Rendering & Filtering
  function getCategories() {
    const set = new Set(STATIONS.map((s) => s.category));
    return ['ALL', 'FAV', 'OFFLINE', ...Array.from(set)];
  }

  function renderCategoryPills() {
    const cats = getCategories();
    dom.categoryPills.innerHTML = '';
    cats.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-pill' + (state.category === cat ? ' active' : '');
      if (cat === 'ALL') btn.textContent = t('allCat');
      else if (cat === 'FAV') btn.textContent = t('favCat');
      else if (cat === 'OFFLINE') btn.textContent = t('offlineCat');
      else btn.textContent = cat;
      btn.addEventListener('click', () => {
        state.category = cat;
        renderCategoryPills();
        renderStationGrid();
      });
      dom.categoryPills.appendChild(btn);
    });
  }

  function getFilteredStations() {
    const q = state.search.trim().toLowerCase();
    return STATIONS.filter((st) => {
      if (state.category === 'FAV' && !state.favorites.has(st.id)) return false;
      if (state.category === 'OFFLINE' && !state.localFiles[st.id]) return false;
      if (!['ALL', 'FAV', 'OFFLINE'].includes(state.category) && st.category !== state.category) return false;
      if (!q) return true;
      if (st.name.toLowerCase().includes(q) || st.genre.toLowerCase().includes(q) || st.freq.toLowerCase().includes(q)) {
        return true;
      }
      return (st.tracks || []).some((tr) => tr.title.toLowerCase().includes(q));
    });
  }

  function renderStationGrid() {
    const list = getFilteredStations();
    dom.dirCount.textContent = t('stationsLive', list.length);
    dom.stationGrid.innerHTML = '';
    const frag = document.createDocumentFragment();

    list.forEach((st) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'station-card' + (st.id === state.activeId ? ' active' : '');
      btn.dataset.id = st.id;
      btn.style.setProperty('--card-accent', st.accent);
      btn.style.setProperty('--card-accent2', st.accent2);

      const sec = getLiveSeconds(st);
      const info = getCurrentTrackInfo(st, sec);
      const hasLocal = Boolean(state.localFiles[st.id]);

      btn.innerHTML = `
        <div class="card-top">
          <span class="card-freq">${st.freq}</span>
          <div class="card-tags">
            ${hasLocal ? '<span class="card-tag-local">OFFLINE</span>' : ''}
            <span class="card-tag-live"></span>
          </div>
        </div>
        <div class="card-name"></div>
        <div class="card-genre"></div>
        <div class="card-now"></div>
      `;
      btn.querySelector('.card-name').textContent = st.name;
      btn.querySelector('.card-genre').textContent = st.genre;
      btn.querySelector('.card-now').textContent = info.current;

      btn.addEventListener('click', () => tuneToStation(st.id, true));
      frag.appendChild(btn);
    });

    dom.stationGrid.appendChild(frag);
  }

  // Interactive GTA 6 Radio Wheel
  function renderWheel() {
    dom.wheelRing.innerHTML = '';
    const count = STATIONS.length;
    const radiusPct = 44;

    STATIONS.forEach((st, i) => {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const x = 50 + radiusPct * Math.cos(angle);
      const y = 50 + radiusPct * Math.sin(angle);

      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'wheel-node' + (st.id === state.activeId ? ' active' : '');
      node.style.left = `${x}%`;
      node.style.top = `${y}%`;
      node.style.setProperty('--node-color', st.accent);
      node.title = `${st.name} (${st.freq})`;

      const shortLabel = st.name
        .replace(/Radio|FM|Records|Classics/gi, '')
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 3)
        .toUpperCase();
      node.textContent = shortLabel || st.name.slice(0, 2).toUpperCase();

      const preview = () => {
        const info = getCurrentTrackInfo(st, getLiveSeconds(st));
        dom.wheelCenterFreq.textContent = st.freq;
        dom.wheelCenterName.textContent = st.name;
        dom.wheelCenterGenre.textContent = st.genre;
        dom.wheelCenterTrack.textContent = info.current;
      };

      node.addEventListener('mouseenter', preview);
      node.addEventListener('focus', preview);
      node.addEventListener('click', () => {
        tuneToStation(st.id, true);
        closeWheel();
      });

      dom.wheelRing.appendChild(node);
    });

    const cur = getStation();
    if (cur) {
      const info = getCurrentTrackInfo(cur, getLiveSeconds(cur));
      dom.wheelCenterFreq.textContent = cur.freq;
      dom.wheelCenterName.textContent = cur.name;
      dom.wheelCenterGenre.textContent = cur.genre;
      dom.wheelCenterTrack.textContent = info.current;
    }
  }

  function openWheel() {
    renderWheel();
    dom.wheelModal.hidden = false;
  }

  function closeWheel() {
    dom.wheelModal.hidden = true;
  }

  // Offline Local Audio Manager Modal
  function renderOfflineManager() {
    dom.offlineList.innerHTML = '';
    const frag = document.createDocumentFragment();

    STATIONS.forEach((st) => {
      const meta = state.localFiles[st.id];
      const row = document.createElement('div');
      row.className = 'offline-row';

      const info = document.createElement('div');
      info.className = 'offline-row-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'offline-row-name';
      nameEl.textContent = `${st.name} (${st.freq})`;
      const fileEl = document.createElement('div');
      fileEl.className = 'offline-row-file';
      fileEl.textContent = meta
        ? `${meta.name} (${(meta.size / (1024 * 1024)).toFixed(1)} MB)`
        : t('noLocalFile');
      info.append(nameEl, fileEl);

      const actions = document.createElement('div');
      actions.className = 'offline-row-actions';

      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*';
      input.hidden = true;
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        await OfflineDB.saveFile(st.id, file);
        state.localFiles = await OfflineDB.getAllMeta();
        renderOfflineManager();
        renderStationGrid();
        updateDeckMeta();
      });

      const pickBtn = document.createElement('button');
      pickBtn.type = 'button';
      pickBtn.className = 'file-btn';
      pickBtn.textContent = meta ? t('replaceFile') : t('attachFile');
      pickBtn.addEventListener('click', () => input.click());
      actions.append(input, pickBtn);

      if (meta) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'file-btn danger';
        delBtn.textContent = t('removeFile');
        delBtn.addEventListener('click', async () => {
          await OfflineDB.deleteFile(st.id);
          state.localFiles = await OfflineDB.getAllMeta();
          renderOfflineManager();
          renderStationGrid();
          updateDeckMeta();
        });
        actions.appendChild(delBtn);
      }

      row.append(info, actions);
      frag.appendChild(row);
    });

    dom.offlineList.appendChild(frag);
  }

  // Initial UI render
  function applyUI() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      el.placeholder = t(key);
    });

    updateConnectionUI();
    updatePlayButtonUI();
    renderCategoryPills();
    updateDeckMeta();
    renderStationGrid();
  }

  function updateConnectionUI() {
    const online = navigator.onLine;
    dom.connectionPill.classList.toggle('offline', !online);
    dom.connectionLabel.textContent = online ? t('liveBadge') : t('offlineBadge');
  }

  // Event Listeners
  function bindEvents() {
    dom.btnPlay.addEventListener('click', togglePlay);
    dom.btnPrev.addEventListener('click', () => switchRelative(-1));
    dom.btnNext.addEventListener('click', () => switchRelative(1));

    dom.btnResync.addEventListener('click', () => {
      if (state.isPlaying) tuneToStation(state.activeId, true);
      else updateClockUI();
    });

    dom.btnFav.addEventListener('click', () => {
      if (state.favorites.has(state.activeId)) state.favorites.delete(state.activeId);
      else state.favorites.add(state.activeId);
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([...state.favorites]));
      updateDeckMeta();
      renderStationGrid();
    });

    dom.volumeSlider.value = String(state.volume);
    dom.volumeVal.textContent = `${state.volume}%`;
    dom.volumeSlider.addEventListener('input', () => {
      state.volume = Number(dom.volumeSlider.value);
      state.muted = state.volume === 0;
      localStorage.setItem(STORAGE_KEYS.volume, String(state.volume));
      applyVolume();
    });

    dom.btnMute.addEventListener('click', () => {
      state.muted = !state.muted;
      applyVolume();
    });

    dom.btnTracklist.addEventListener('click', () => {
      const open = !dom.tracklistBody.hidden;
      dom.tracklistBody.hidden = open;
      dom.btnTracklist.setAttribute('aria-expanded', String(!open));
    });

    dom.searchInput.addEventListener('input', () => {
      state.search = dom.searchInput.value;
      renderStationGrid();
    });

    dom.btnWheel.addEventListener('click', openWheel);
    dom.btnCloseWheel.addEventListener('click', closeWheel);
    dom.wheelModal.addEventListener('click', (e) => {
      if (e.target === dom.wheelModal) closeWheel();
    });
    dom.wheelModal.addEventListener('wheel', (e) => {
      e.preventDefault();
      switchRelative(e.deltaY > 0 ? 1 : -1);
      renderWheel();
    }, { passive: false });

    dom.btnOfflineMgr.addEventListener('click', () => {
      renderOfflineManager();
      dom.offlineModal.hidden = false;
    });
    const closeOffline = () => { dom.offlineModal.hidden = true; };
    dom.btnCloseOffline.addEventListener('click', closeOffline);
    dom.btnDoneOffline.addEventListener('click', closeOffline);
    dom.offlineModal.addEventListener('click', (e) => {
      if (e.target === dom.offlineModal) closeOffline();
    });
    dom.btnClearOffline.addEventListener('click', async () => {
      await OfflineDB.clearAll();
      state.localFiles = {};
      renderOfflineManager();
      renderStationGrid();
      updateDeckMeta();
    });

    dom.btnSfx.classList.toggle('active', state.sfxEnabled);
    dom.btnSfx.addEventListener('click', () => {
      state.sfxEnabled = !state.sfxEnabled;
      localStorage.setItem(STORAGE_KEYS.sfx, state.sfxEnabled ? '1' : '0');
      dom.btnSfx.classList.toggle('active', state.sfxEnabled);
    });

    // Car / Driving Mode controls
    dom.btnDriveMode.addEventListener('click', openDriveMode);
    dom.btnExitDrive.addEventListener('click', closeDriveMode);
    dom.btnDrivePrev.addEventListener('click', () => {
      hapticTap(20);
      switchRelative(-1);
    });
    dom.btnDriveNext.addEventListener('click', () => {
      hapticTap(20);
      switchRelative(1);
    });
    dom.btnDrivePlay.addEventListener('click', () => {
      hapticTap(25);
      togglePlay();
    });
    dom.btnDriveVoice.addEventListener('click', () => {
      state.driveVoice = !state.driveVoice;
      localStorage.setItem(STORAGE_KEYS.driveVoice, state.driveVoice ? '1' : '0');
      dom.btnDriveVoice.setAttribute('aria-pressed', String(state.driveVoice));
      if (state.driveVoice) announceStation(getStation());
    });

    // Swipe Left / Right anywhere in Car Mode
    let touchStartX = 0;
    let touchStartY = 0;
    dom.driveSwipeArea.addEventListener('touchstart', (e) => {
      const touch = e.changedTouches?.[0];
      if (!touch) return;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
    }, { passive: true });
    dom.driveSwipeArea.addEventListener('touchend', (e) => {
      const touch = e.changedTouches?.[0];
      if (!touch) return;
      const dx = touch.clientX - touchStartX;
      const dy = touch.clientY - touchStartY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        hapticTap(24);
        switchRelative(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.driveMode) {
        requestWakeLock();
      }
    });

    window.addEventListener('online', () => {
      updateConnectionUI();
      showNotice('');
      loadYouTubeAPI();
    });
    window.addEventListener('offline', () => {
      updateConnectionUI();
      showNotice(t('offlineNotice'));
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight' || e.key === ']') {
        e.preventDefault();
        switchRelative(1);
      } else if (e.key === 'ArrowLeft' || e.key === '[') {
        e.preventDefault();
        switchRelative(-1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        state.volume = Math.min(100, state.volume + 5);
        state.muted = false;
        dom.volumeSlider.value = String(state.volume);
        applyVolume();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        state.volume = Math.max(0, state.volume - 5);
        dom.volumeSlider.value = String(state.volume);
        applyVolume();
      } else if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'q') {
        e.preventDefault();
        if (dom.wheelModal.hidden) openWheel();
        else closeWheel();
      } else if (e.key.toLowerCase() === 'm') {
        state.muted = !state.muted;
        applyVolume();
      } else if (e.key.toLowerCase() === 's') {
        if (state.isPlaying) tuneToStation(state.activeId, true);
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (state.driveMode) closeDriveMode();
        else openDriveMode();
      } else if (e.key >= '1' && e.key <= '6') {
        const presetId = state.presets[Number(e.key) - 1];
        if (presetId) tuneToStation(presetId, true);
      } else if (e.key === 'Escape') {
        closeWheel();
        closeDriveMode();
        dom.offlineModal.hidden = true;
      }
    });
  }

  // Boot
  async function init() {
    try {
      state.localFiles = await OfflineDB.getAllMeta();
    } catch {
      state.localFiles = {};
    }

    bindEvents();
    setupMediaSessionHandlers();
    applyUI();
    openDriveMode();

    if (navigator.onLine && window.location.protocol !== 'file:') {
      loadYouTubeAPI();
    } else if (window.location.protocol === 'file:') {
      showNotice(t('fileProtocolNotice'));
    }

    // 24/7 Live Clock ticker
    setInterval(updateClockUI, 1000);

    // Register Service Worker for Offline PWA shell
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})();
