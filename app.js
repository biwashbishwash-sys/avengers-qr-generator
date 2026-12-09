(() => {
  const QRForge = (() => {
    const EXP = new Uint8Array(256);
    const LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 256; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x = x & 0x80 ? (x << 1) ^ 0x11d : x << 1;
      x &= 0xff;
    }

    function gfMul(a, b) {
      return a === 0 || b === 0 ? 0 : EXP[(LOG[a] + LOG[b]) % 255];
    }

    function rsGeneratorPoly(degree) {
      let poly = Array.of(1);
      for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsComputeECC(data, eccLen) {
      const gen = rsGeneratorPoly(eccLen);
      const res = new Uint8Array(eccLen);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ res.at(0);
        res.copyWithin(0, 1);
        res[eccLen - 1] = 0;
        for (let j = 0; j < eccLen; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
      return res;
    }

    const VERSIONS = Array.of(
      { ver: 1, totalCw: 26, eccPerBlock: 10, numBlocks: 1, capacity: 14 },
      { ver: 2, totalCw: 44, eccPerBlock: 16, numBlocks: 1, capacity: 26 },
      { ver: 3, totalCw: 70, eccPerBlock: 26, numBlocks: 1, capacity: 42 },
      { ver: 4, totalCw: 100, eccPerBlock: 18, numBlocks: 2, capacity: 62 },
      { ver: 5, totalCw: 134, eccPerBlock: 24, numBlocks: 2, capacity: 84 },
      { ver: 6, totalCw: 172, eccPerBlock: 16, numBlocks: 4, capacity: 106 },
      { ver: 7, totalCw: 196, eccPerBlock: 18, numBlocks: 4, capacity: 122 },
      { ver: 8, totalCw: 242, eccPerBlock: 22, numBlocks: 4, capacity: 152 },
      { ver: 9, totalCw: 292, eccPerBlock: 22, numBlocks: 5, capacity: 180 },
      { ver: 10, totalCw: 346, eccPerBlock: 26, numBlocks: 5, capacity: 213 }
    );

    const ALIGN_POS = {
      1: Array.of(),
      2: Array.of(6, 18),
      3: Array.of(6, 22),
      4: Array.of(6, 26),
      5: Array.of(6, 30),
      6: Array.of(6, 34),
      7: Array.of(6, 22, 38),
      8: Array.of(6, 24, 42),
      9: Array.of(6, 26, 46),
      10: Array.of(6, 28, 50)
    };

    const FORMAT_BITS_M_MASK0 = 0x5412;

    function encode(text) {
      const bytes = new TextEncoder().encode(text);
      const spec = VERSIONS.find((v) => bytes.length <= v.capacity);
      if (!spec) throw new Error('URL exceeds maximum QR capacity (213 characters).');

      const { ver, totalCw, eccPerBlock, numBlocks } = spec;
      const totalDataCw = totalCw - eccPerBlock * numBlocks;

      const bits = Array.of();
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
      };

      pushBits(0b0100, 4);
      pushBits(bytes.length, ver >= 10 ? 16 : 8);
      for (const b of bytes) pushBits(b, 8);
      pushBits(0, Math.min(4, totalDataCw * 8 - bits.length));
      while (bits.length % 8 !== 0) bits.push(0);

      const dataCw = Array.of();
      for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
        dataCw.push(byte);
      }

      const padBytes = Array.of(0xec, 0x11);
      let padIdx = 0;
      while (dataCw.length < totalDataCw) {
        dataCw.push(padBytes[padIdx % 2]);
        padIdx++;
      }

      const shortBlocks = numBlocks - (totalDataCw % numBlocks);
      const shortLen = Math.floor(totalDataCw / numBlocks);
      const blocks = Array.of();
      const eccBlocks = Array.of();
      let offset = 0;

      for (let b = 0; b < numBlocks; b++) {
        const len = b < shortBlocks ? shortLen : shortLen + 1;
        const slice = dataCw.slice(offset, offset + len);
        offset += len;
        blocks.push(slice);
        eccBlocks.push(rsComputeECC(slice, eccPerBlock));
      }

      const finalCw = Array.of();
      const maxDataLen = shortLen + (shortBlocks === numBlocks ? 0 : 1);
      for (let i = 0; i < maxDataLen; i++) {
        for (let b = 0; b < numBlocks; b++) {
          if (i < blocks[b].length) finalCw.push(blocks[b][i]);
        }
      }
      for (let i = 0; i < eccPerBlock; i++) {
        for (let b = 0; b < numBlocks; b++) {
          finalCw.push(eccBlocks[b][i]);
        }
      }

      const size = ver * 4 + 17;
      const grid = Array.from({ length: size }, () => new Int8Array(size));
      const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

      const setMod = (r, c, dark, func = true) => {
        if (r < 0 || r >= size || c < 0 || c >= size) return;
        grid[r][c] = dark ? 1 : -1;
        if (func) isFunc[r][c] = 1;
      };

      const placeFinder = (r0, c0) => {
        for (let r = -1; r <= 7; r++) {
          for (let c = -1; c <= 7; c++) {
            const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
            const inRing = r === 0 || r === 6 || c === 0 || c === 6;
            const inCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
            setMod(r0 + r, c0 + c, inOuter && (inRing || inCore), true);
          }
        }
      };
      placeFinder(0, 0);
      placeFinder(0, size - 7);
      placeFinder(size - 7, 0);

      const aligns = ALIGN_POS[ver];
      for (const r of aligns) {
        for (const c of aligns) {
          if (isFunc[r][c]) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
              setMod(r + dr, c + dc, dark, true);
            }
          }
        }
      }

      for (let i = 8; i < size - 8; i++) {
        if (!isFunc.at(6)[i]) setMod(6, i, i % 2 === 0, true);
        if (!isFunc[i].at(6)) setMod(i, 6, i % 2 === 0, true);
      }

      setMod(size - 8, 8, true, true);
      for (let i = 0; i < 9; i++) {
        if (i !== 6) {
          isFunc.at(8)[i] = 1;
          isFunc[i][8] = 1;
        }
      }
      for (let i = 0; i < 8; i++) {
        isFunc.at(8)[size - 1 - i] = 1;
        isFunc[size - 1 - i][8] = 1;
      }

      if (ver >= 7) {
        const VER_BITS = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 };
        const vBits = VER_BITS[ver];
        for (let i = 0; i < 18; i++) {
          const bit = ((vBits >>> i) & 1) === 1;
          const r = Math.floor(i / 3);
          const c = size - 11 + (i % 3);
          setMod(r, c, bit, true);
          setMod(c, r, bit, true);
        }
      }

      let bitIdx = 0;
      const totalBits = finalCw.length * 8;
      let upward = true;

      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let step = 0; step < size; step++) {
          const r = upward ? size - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = right - dx;
            if (isFunc[r][c]) continue;
            let dark = false;
            if (bitIdx < totalBits) {
              const cw = finalCw[bitIdx >>> 3];
              dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1;
              bitIdx++;
            }
            if ((r + c) % 2 === 0) dark = !dark;
            setMod(r, c, dark, false);
          }
        }
        upward = !upward;
      }

      for (let i = 0; i < 15; i++) {
        const dark = ((FORMAT_BITS_M_MASK0 >>> i) & 1) === 1;
        if (i < 6) setMod(i, 8, dark, true);
        else if (i < 8) setMod(i + 1, 8, dark, true);
        else setMod(size - 15 + i, 8, dark, true);

        if (i < 8) setMod(8, size - 1 - i, dark, true);
        else if (i < 9) setMod(8, 15 - i, dark, true);
        else setMod(8, 14 - i, dark, true);
      }

      return { size, grid };
    }

    function toDataURL(text, fgColor, bgColor, pixelSize = 1024) {
      const { size, grid } = encode(text);
      const quietZone = 4;
      const totalModules = size + quietZone * 2;
      const scale = Math.floor(pixelSize / totalModules);
      const canvasSize = totalModules * scale;

      const offCanvas = document.createElement('canvas');
      offCanvas.width = canvasSize;
      offCanvas.height = canvasSize;
      const octx = offCanvas.getContext('2d');

      octx.fillStyle = bgColor;
      octx.fillRect(0, 0, canvasSize, canvasSize);

      octx.fillStyle = fgColor;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (grid[r][c] === 1) {
            octx.fillRect((c + quietZone) * scale, (r + quietZone) * scale, scale, scale);
          }
        }
      }

      return offCanvas.toDataURL('image/png');
    }

    return { toDataURL };
  })();

  const appContainer = document.getElementById('app-container');
  const qrForm = document.getElementById('qr-form');
  const urlInput = document.getElementById('url-input');
  const consolePanel = document.getElementById('console-panel');
  const statusMsg = document.getElementById('status-msg');
  const fgColorInput = document.getElementById('fg-color');
  const bgColorInput = document.getElementById('bg-color');
  const stage3d = document.getElementById('stage-3d');
  const qrCard3d = document.getElementById('qr-card-3d');
  const holoIdle = document.getElementById('holo-idle');
  const qrOutputWrap = document.getElementById('qr-output-wrap');
  const qrPreviewImg = document.getElementById('qr-preview-img');
  const targetReadout = document.getElementById('target-readout');

  const downloadBtn = document.getElementById('download-btn');
  const canvas = document.getElementById('lightning-canvas');
  const ctx = canvas.getContext('2d');
  const stormFlash = document.getElementById('storm-flash');
  let currentValidUrl = '';
  let latestHighResDataUrl = '';
  let bolts = Array.of();
  let sparks = Array.of();

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function validateAndSanitizeUrl(rawInput) {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { valid: false, error: 'TARGET REQUIRED: Enter a URL before summoning.' };
    }

    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
      return { valid: false, error: 'SECURITY BLOCK: Unsafe URI protocol detected.' };
    }

    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, error: 'INVALID PROTOCOL: Only HTTP and HTTPS are permitted.' };
      }
      if (!parsed.hostname.includes('.')) {
        return { valid: false, error: 'INVALID DOMAIN: Enter a complete domain (e.g., example.com).' };
      }
      return { valid: true, url: parsed.href };
    } catch {
      return { valid: false, error: 'MALFORMED URL: Check syntax and try again.' };
    }
  }

  function createLightningSegments(x1, y1, x2, y2, displace) {
    if (displace < 4) {
      return Array.of({ x1, y1, x2, y2 });
    }

    const midX = (x1 + x2) / 2 + (Math.random() - 0.5) * displace;
    const midY = (y1 + y2) / 2 + (Math.random() - 0.5) * displace;
    return Array.of(
      ...createLightningSegments(x1, y1, midX, midY, displace / 1.85),
      ...createLightningSegments(midX, midY, x2, y2, displace / 1.85)
    );
  }

  function spawnLightningStrike() {
    const inputRect = urlInput.getBoundingClientRect();
    const cardRect = qrCard3d.getBoundingClientRect();
    const target1X = inputRect.left + inputRect.width * (0.3 + Math.random() * 0.4);
    const target1Y = inputRect.top + inputRect.height / 2;
    const target2X = cardRect.left + cardRect.width / 2;
    const target2Y = cardRect.top + cardRect.height / 2;
    const skyX1 = target1X + (Math.random() - 0.5) * 260;
    const skyX2 = target2X + (Math.random() - 0.5) * 300;
    bolts.push(
      { segments: createLightningSegments(skyX1, 0, target1X, target1Y, 130), alpha: 1, width: 3.5 },
      { segments: createLightningSegments(target1X, target1Y, target2X, target2Y, 95), alpha: 1, width: 3.0 },
      { segments: createLightningSegments(skyX2, 0, target2X, target2Y, 140), alpha: 1, width: 2.5 }
    );

    for (let i = 0; i < 36; i++) {
      const originX = i < 18 ? target1X : target2X;
      const originY = i < 18 ? target1Y : target2Y;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 7;
      sparks.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1
      });
    }

    stormFlash.classList.add('active');
    consolePanel.classList.add('electrified');
    appContainer.classList.remove('thunder-shake');
    void appContainer.offsetWidth;
    appContainer.classList.add('thunder-shake');

    setTimeout(() => {
      stormFlash.classList.remove('active');
      consolePanel.classList.remove('electrified');
    }, 180);
  }

  function renderStormLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      ctx.save();
      ctx.strokeStyle = `rgba(220, 252, 255, ${bolt.alpha})`;
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 22;
      ctx.lineWidth = bolt.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      bolt.segments.forEach((seg, idx) => {
        if (idx === 0) ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
      });
      ctx.stroke();
      ctx.restore();
      bolt.alpha -= 0.065;
      if (bolt.alpha <= 0) bolts.splice(i, 1);
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.15;
      p.life -= 0.04;
      ctx.save();
      ctx.fillStyle = `rgba(0, 240, 255, ${p.life})`;
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (p.life <= 0) sparks.splice(i, 1);
    }

    requestAnimationFrame(renderStormLoop);
  }

  renderStormLoop();

  function generateQrMatrix(urlText, animateReveal = true) {
    try {
      latestHighResDataUrl = QRForge.toDataURL(urlText, fgColorInput.value, bgColorInput.value, 1024);
    } catch (err) {
      statusMsg.classList.remove('success');
      statusMsg.textContent = err.message || 'QR ENCODING ERROR';
      return;
    }

    qrPreviewImg.src = latestHighResDataUrl;
    holoIdle.classList.add('hidden');
    qrOutputWrap.classList.remove('hidden');
    downloadBtn.classList.remove('hidden');
    targetReadout.textContent = urlText;

    if (animateReveal) {
      qrCard3d.classList.remove('materialize');
      void qrCard3d.offsetWidth;
      qrCard3d.classList.add('materialize');
    }
  }

  stage3d.addEventListener('mousemove', (e) => {
    const rect = qrCard3d.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const normX = Math.max(-1, Math.min(1, (e.clientX - centerX) / (rect.width / 2)));
    const normY = Math.max(-1, Math.min(1, (e.clientY - centerY) / (rect.height / 2)));
    const maxTilt = 18;
    const rotateY = normX * maxTilt;
    const rotateX = -normY * maxTilt;
    qrCard3d.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
  });

  stage3d.addEventListener('mouseleave', () => {
    qrCard3d.style.transform = 'rotateX(0deg) rotateY(0deg)';
  });

  qrForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = validateAndSanitizeUrl(urlInput.value);
    if (!result.valid) {
      statusMsg.classList.remove('success');
      statusMsg.textContent = result.error;
      return;
    }

    currentValidUrl = result.url;
    urlInput.value = currentValidUrl;
    statusMsg.classList.add('success');
    statusMsg.textContent = 'THUNDERSTRIKE CONFIRMED // MATRIX FORGED';
    spawnLightningStrike();
    setTimeout(spawnLightningStrike, 140);
    setTimeout(() => {
      generateQrMatrix(currentValidUrl, true);
    }, 220);
  });

  [fgColorInput, bgColorInput].forEach((picker) => {
    picker.addEventListener('input', () => {
      if (currentValidUrl) {
        generateQrMatrix(currentValidUrl, false);
      }
    });
  });

  downloadBtn.addEventListener('click', () => {
    if (!latestHighResDataUrl) return;

    const link = document.createElement('a');
    link.href = latestHighResDataUrl;
    link.download = 'bifrost-qr-code.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
})();