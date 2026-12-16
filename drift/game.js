(() => {
  'use strict';
  const { createCar, step, collide, clamp, approach } = window.DriftPhysics;
  const $ = (id) => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d', { alpha: false });
  const mini = $('minimap'), mctx = mini.getContext('2d');
  const W = 2600, H = 1800;
  const roadColor = '#46504f', roadEdge = '#b9beab';
  const groundColor = '#829078';
  const lot = { x: 190, y: 360, w: 990, h: 1090 };
  const spawns = { lot: { x: 720, y: 1120, angle: -Math.PI / 2 }, circuit: { x: 1840, y: 1414, angle: Math.PI } };
  let zone = 'lot', car = createCar(spawns.lot.x, spawns.lot.y, spawns.lot.angle);
  const keys = new Set(), touch = new Map();
  let paused = false, overview = false, driven = false, soundEnabled = false, helpWasPaused = false;
  let width = 1, height = 1, dpr = 1, lastTime = 0, accumulator = 0, frame = 0;
  let toastTimer, lastWheels = null, audio = null, smokeBudget = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const camera = { x: car.x, y: car.y - 40, zoom: .77 };
  const obstacles = [], trees = [], cones = [], particles = [];
  let seed = 43;
  function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function layer(w = W, h = H) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  const scenery = layer(), s = scenery.getContext('2d');
  const rubber = layer(), r = rubber.getContext('2d');
  const miniBackground = layer(200, 136);
  const track = new Path2D('M 1740 1430 C 1480 1450 1310 1290 1410 1070 C 1450 982 1480 925 1515 850 C 1577 717 1415 710 1430 565 C 1445 410 1590 305 1760 335 L 2100 380 C 2300 405 2420 585 2310 775 C 2245 900 2080 855 2055 1010 C 2030 1170 2240 1190 2180 1330 C 2135 1430 1950 1420 1740 1430 Z');
  const connector = new Path2D('M 1090 1130 L 1380 1130');
  function rounded(g, x, y, w, h, radius, fill, stroke, lineWidth = 1) {
    g.beginPath(); g.roundRect(x, y, w, h, radius);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lineWidth; g.stroke(); }
  }
  function line(g, x1, y1, x2, y2, color, lineWidth = 1) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineWidth = lineWidth; g.strokeStyle = color; g.stroke();
  }
  function circle(g, x, y, radius, fill, stroke, lineWidth = 1) {
    g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lineWidth; g.stroke(); }
  }
  function lettering(g, text, x, y, size = 14, color = '#c4c9b5', align = 'left') {
    g.fillStyle = color; g.font = `500 ${size}px monospace`; g.textAlign = align; g.fillText(text, x, y);
  }
  function arrow(x, y, angle, scale = 1) {
    s.save(); s.translate(x, y); s.rotate(angle); s.scale(scale, scale);
    s.globalAlpha = .45; s.fillStyle = '#d0d2bd';
    s.beginPath(); s.moveTo(0,-25); s.lineTo(14,-6); s.lineTo(5,-6); s.lineTo(5,23); s.lineTo(-5,23); s.lineTo(-5,-6); s.lineTo(-14,-6); s.closePath(); s.fill(); s.restore();
  }
  function planter(x, y, w, h) {
    rounded(s, x + 8, y + 10, w, h, 22, '#28392c28');
    rounded(s, x, y, w, h, 22, '#b9bfab');
    rounded(s, x + 7, y + 7, w - 14, h - 14, 16, '#6e805f');
    obstacles.push({ x: x + 3, y: y + 3, w: w - 6, h: h - 6 });
    for (let tx = x + 38; tx < x + w - 15; tx += 70) trees.push({ x: tx, y: y + h / 2, radius: 25 + random() * 7 });
  }
  function building(x, y, w, h) {
    rounded(s, x + 13, y + 18, w, h, 5, '#31433230');
    rounded(s, x, y, w, h, 4, '#c9c9b7', '#5d6b5825', 3);
    rounded(s, x + 6, y + 6, w - 12, h - 12, 2, '#a9b2a0');
    for (let ry = y + 15; ry < y + h - 5; ry += 10) line(s, x + 7, ry, x + w - 7, ry, '#84957e60');
    rounded(s, x + 20, y + 22, 45, 35, 2, '#939e8d', '#bac1ae', 3);
    circle(s, x + 42, y + 39, 10, '#6f7f6c');
    obstacles.push({ x, y, w, h });
  }
  function tree(g, t) {
    const { x, y, radius } = t;
    circle(g, x + 13, y + 18, radius * 1.1, '#283c2a24');
    circle(g, x, y, radius, '#546e50');
    const colors = ['#607c59','#66825d','#729067','#7c956d'];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      circle(g, x + Math.cos(a) * radius * .4, y + Math.sin(a) * radius * .4, radius * .63, colors[i % 4]);
    }
    circle(g, x - radius * .15, y - radius * .22, radius * .55, '#829b72');
    circle(g, x - radius * .22, y - radius * .33, radius * .28, '#91a67c60');
  }
  function addCone(x, y) { cones.push({ x, y, homeX: x, homeY: y, vx: 0, vy: 0, angle: random() * 2, down: false }); }
  function carArt(g, x, y, angle, color, steering = 0, braking = false, player = false) {
    g.save(); g.translate(x, y); g.rotate(angle);
    rounded(g, -20 + 4, -12 + 6, 46, 25, 7, '#17211c48');
    // The front of the vehicle points along the local positive X axis.
    for (const side of [-1, 1]) {
      rounded(g, -16, side * 14 - 3, 11, 6, 1.5, '#242b29');
      g.save(); g.translate(13, side * 14); g.rotate(steering * .45); rounded(g, -5, -3, 10, 6, 1.5, '#202725'); g.restore();
    }
    rounded(g, -23, -13, 47, 26, 6, color);
    rounded(g, -19, -11, 36, 22, 4, color);
    line(g, -17, -11, 16, -11, '#ffffff3b', 1.2);
    line(g, -17, 11, 17, 11, '#17251d35', 1.5);
    rounded(g, -13, -10, 23, 20, 4, '#263b3b');
    g.fillStyle = '#95b5ac';g.beginPath();g.moveTo(5,-9);g.lineTo(11,-7);g.lineTo(11,7);g.lineTo(5,9);g.closePath();g.fill();
    g.fillStyle = '#72958d'; g.beginPath();g.moveTo(-11,-8);g.lineTo(-15,-6);g.lineTo(-15,6);g.lineTo(-11,8);g.closePath();g.fill();
    rounded(g, -10, -8, 15, 16, 2, color);
    line(g, -9, -7, 3, -7, '#ffffff30');
    rounded(g, 13, -9, 6, 18, 2, '#ffffff0c');
    rounded(g, 21, -10, 3, 6, 1, '#f3edc4'); rounded(g, 21, 4, 3, 6, 1, '#f3edc4');
    rounded(g, -23, -10, 3, 6, 1, braking ? '#ff9875' : '#a74037'); rounded(g, -23, 4, 3, 6, 1, braking ? '#ff9875' : '#a74037');
    line(g, -20, -12, -20, 12, '#233731', 2);
    rounded(g, 3, -16, 5, 3, 1, color);rounded(g, 3, 13, 5, 3, 1, color);
    if (player) { line(g, 14, -5, 14, 5, '#e2ac8240'); rounded(g, -23, -4, 2, 8, .5, '#e9dfc2'); }
    g.restore();
  }

  function createWorld() {
    s.fillStyle = groundColor; s.fillRect(0, 0, W, H);
    // Seeded grain stays fixed to the ground rather than shimmering as the camera moves.
    for (let i = 0; i < 36000; i++) {
      s.fillStyle = i % 2 ? '#b2bc9420' : '#435b3a14';
      const size = 1 + random() * 3;s.fillRect(random() * W, random() * H, size, size);
    }
    // Pale service footpath around the lot.
    rounded(s, 149, 319, 1072, 1172, 53, '#9fa88f');
    rounded(s, 163, 333, 1044, 1144, 42, '#c1c3ae');
    s.lineCap = 'round'; s.lineJoin = 'round';
    s.strokeStyle = '#67785e'; s.lineWidth = 222; s.stroke(track);
    s.strokeStyle = roadEdge; s.lineWidth = 196; s.stroke(track);
    s.strokeStyle = '#d9d4b9'; s.lineWidth = 184; s.stroke(track);
    s.setLineDash([20, 20]); s.strokeStyle = '#ba7658'; s.stroke(track); s.setLineDash([]);
    s.strokeStyle = roadEdge; s.lineWidth = 148; s.stroke(connector);
    // Fill all paved areas after their shoulders so junctions meet without a curb across them.
    rounded(s, lot.x, lot.y, lot.w, lot.h, 25, roadColor);
    s.lineWidth = 166; s.strokeStyle = roadColor; s.stroke(track);
    s.strokeStyle = roadColor; s.lineWidth = 130; s.stroke(connector);
    s.setLineDash([15, 24]); s.lineWidth = 2; s.strokeStyle = '#cbd0b544'; s.stroke(track); s.setLineDash([]);
    s.save();s.globalAlpha = .3;s.strokeStyle = '#c8ccba';s.lineWidth = 2;s.setLineDash([12,18]);s.stroke(connector);s.restore();
    // Asphalt aggregate, clipped to paved areas.
    for (let i = 0; i < 38000; i++) {
      const x = random() * W, y = random() * H;
      if (onRoad(x, y)) { s.fillStyle = i % 3 ? '#ced3be09' : '#16272318';s.fillRect(x, y, 1 + random(), 1 + random()); }
    }
    // A few repairs give the expanse of tarmac a sense of scale.
    rounded(s, 720, 742, 255, 114, 4, '#4b555330');
    line(s, 193, 1000, 1160, 1000, '#293d3317');
    line(s, 793, 362, 793, 1434, '#293d3314');
    // Parking bays around the edges, leaving the center open for drifting.
    s.strokeStyle = '#c2c8b183'; s.lineWidth = 2;
    for (let x = 290; x < 1110; x += 67) {
      line(s, x, 390, x, 485, '#c2c8b183', 2);
      if (x < 1020) line(s, x, 1320, x, 1415, '#c2c8b178', 2);
      rounded(s, x + 12, 398, 38, 5, 1, '#939b8666');
    }
    line(s, 290, 485, 1094, 485, '#c2c8b183', 2);
    line(s, 290, 1320, 960, 1320, '#c2c8b178', 2);
    for (let y = 600; y < 1280; y += 66) line(s, 221, y, 316, y, '#c2c8b16b', 2);
    line(s, 316, 600, 316, 1260, '#c2c8b16b', 2);
    lettering(s, 'P', 1035, 1265, 43, '#bcc3af70', 'center');
    lettering(s, '01', 350, 440, 14, '#bcc3af63', 'center');
    lettering(s, '02', 417, 440, 14, '#bcc3af63', 'center');
    // Hatched no-parking corners.
    s.save();s.beginPath();s.rect(1040,1320,108,93);s.clip();
    for (let d = -100; d < 150; d += 17) line(s, 1035 + d, 1415, 1130 + d, 1320, '#c5bc8260', 3);
    s.restore();
    planter(455, 550, 430, 69);
    planter(430, 1230, 295, 56);
    // Practice circle: paint, not a wall.
    circle(s, 688, 917, 184, null, '#bfc5b336', 2);
    s.save();s.setLineDash([4,16]);circle(s, 688, 917, 169, null, '#bfc5b31c', 2);s.restore();
    lettering(s, 'MAKE SOME ROOM', 688, 900, 13, '#d1d3bb45', 'center');
    lettering(s, 'FOR A LITTLE SIDEWAYS.', 688, 923, 10, '#d1d3bb30', 'center');
    lettering(s, 'THE LOT', 1028, 713, 25, '#c1c8b35c', 'center');
    lettering(s, 'TAKE IT EASY', 1028, 737, 10, '#c1c8b335', 'center');
    lettering(s, 'CIRCUIT  →', 1250, 1095, 13, '#b7bea586', 'center');
    arrow(1050, 905, Math.PI);arrow(365, 1090, 0);arrow(560, 1160, Math.PI / 2, .8);
    building(435, 206, 408, 112);
    lettering(s, 'NORTHSIDE   /   MOTOR WORKS', 639, 272, 16, '#e2e2cb', 'center');
    // Garage aprons and shutters sit outside the driving area.
    for (let i = 0; i < 3; i++) { rounded(s, 467 + i * 121, 314, 84, 9, 1, '#586c58'); }
    building(987, 215, 125, 102);
    lettering(s, 'SERVICE', 1049, 273, 10, '#e5e6ce', 'center');
    // Infield, signage, and a small paddock.
    rounded(s, 1730, 700, 178, 83, 8, '#79876d');
    lettering(s, '02', 1819, 699, 75, '#c1c8a65c', 'center');
    lettering(s, 'THE CIRCUIT', 1819, 733, 18, '#d6dbc08c', 'center');
    lettering(s, 'FIND YOUR OWN LINE', 1819, 757, 10, '#d6dbc059', 'center');
    for (let i = 0; i < 5; i++) { rounded(s, 1770 + i * 24, 831, 18, 5, 1, '#acb49b'); }
    // Parked cars occupy marked bays and have solid body collisions.
    const placements = [
      [323,442,-Math.PI/2,'#adbcad'],[524,442,-Math.PI/2,'#d4c9aa'],[658,442,-Math.PI/2,'#7d9998'],[994,442,-Math.PI/2,'#747e72'],
      [267,699,0,'#b2a394'],[267,897,0,'#b9c0af'],[803,1368,Math.PI/2,'#d0c5a3'],[870,1368,Math.PI/2,'#81948a']
    ];
    for (const [x,y,angle,color] of placements) {
      const vertical = Math.abs(Math.sin(angle)) > .5;
      obstacles.push({ x:x-(vertical?13:23), y:y-(vertical?23:13), w:vertical?26:46, h:vertical?46:26 });
      carArt(s,x,y,angle,color);
    }
    // Low concrete blocks define the edge without walling the driver into the lot.
    for (let y = 698; y <= 1000; y += 92) {
      rounded(s, 1152, y + 3, 13, 52, 3, '#293b2b25');rounded(s, 1148, y, 13, 52, 3, '#b7bba7');
      line(s,1150,y+10,1159,y+18,'#8d9b83',3);obstacles.push({x:1148,y,w:13,h:52});
    }
    for (const [x,y] of [[490,725],[900,1110],[950,1175],[1050,1215],[1120,1035],[1185,1035],[1250,1035],[1810,1285],[1880,1280]]) addCone(x,y);
    // Loose slalom cones can be nudged out of the way.
    for (let i = 0; i < 4; i++) addCone(385 + i * 120, 690 + (i % 2) * 35);
    for (let x = 100; x < 2540; x += 105 + random() * 30) {
      trees.push({x,y:100+random()*45,radius:26+random()*19});
      trees.push({x,y:1650+random()*55,radius:27+random()*17});
    }
    for (let y = 270; y < 1570; y += 115) {
      trees.push({x:76+random()*25,y,radius:25+random()*14});
      trees.push({x:2490+random()*30,y:y+random()*45,radius:29+random()*17});
    }
    for (const [x,y,radius] of [[1240,405,31],[1250,485,39],[1290,310,36],[1850,950,36],[1788,1000,30],[1880,1020,32],[1710,1060,38],[1680,1160,31],[1980,555,30],[2030,592,36],[931,1550,35],[982,1575,25],[1500,1540,31],[2275,1060,32],[2320,1110,39]]) trees.push({x,y,radius});
    // Small lawn tufts, all outside the tarmac.
    for (let i = 0; i < 650; i++) {
      const x = random()*W, y = random()*H;
      if (!onRoad(x,y)) { line(s,x,y,x+3,y-5,'#546e4929');line(s,x+3,y,x+5,y-4,'#546e4929'); }
    }
    for (const t of trees) { tree(s,t);obstacles.push({x:t.x,y:t.y,radius:t.radius*.52}); }
    // Perimeter fence, with a wide south gate.
    s.strokeStyle='#53695055';s.lineWidth=2;s.strokeRect(27,27,W-54,H-54);
    for(let x=40;x<W-40;x+=37){line(s,x,23,x,32,'#4e634d88',3);line(s,x,H-32,x,H-23,'#4e634d88',3);}
    const bg = miniBackground.getContext('2d');
    bg.fillStyle='#dee3d5';bg.fillRect(0,0,200,136);bg.save();bg.scale(200/W,136/H);
    bg.fillStyle='#b2bdab';bg.beginPath();bg.roundRect(lot.x,lot.y,lot.w,lot.h,25);bg.fill();
    bg.lineWidth=180;bg.strokeStyle='#b2bdab';bg.stroke(track);bg.lineWidth=130;bg.stroke(connector);
    bg.fillStyle='#cbd3c0';bg.fillRect(455,550,430,69);bg.fillRect(430,1230,295,56);bg.restore();
  }
  // Use the same paths for rendering and grip; the painted practice ring is fully drivable.
  const surface = layer(1, 1).getContext('2d');
  function onRoad(x,y) {
    if (x >= lot.x && x <= lot.x + lot.w && y >= lot.y && y <= lot.y + lot.h) return true;
    surface.lineWidth = 166;
    if(surface.isPointInStroke(track,x,y)) return true;
    surface.lineWidth=130;surface.lineCap='round';return surface.isPointInStroke(connector,x,y);
  }

  function inputState() {
    const held = new Set(touch.values());
    return {
      throttle: keys.has('KeyW') || keys.has('ArrowUp') || held.has('throttle'),
      brake: keys.has('KeyS') || keys.has('ArrowDown') || held.has('brake'),
      left: keys.has('KeyA') || keys.has('ArrowLeft') || held.has('left'),
      right: keys.has('KeyD') || keys.has('ArrowRight') || held.has('right'),
      handbrake: keys.has('Space') || held.has('handbrake')
    };
  }
  function releaseControls() { keys.clear();touch.clear();document.querySelectorAll('.held').forEach(el=>el.classList.remove('held')); }
  function notify(text) { clearTimeout(toastTimer);$('toast').textContent=text;$('toast').classList.add('visible');toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2200); }
  function setPause(value) {
    paused=value;releaseControls();$('pause-panel').hidden=!value;$('pause').setAttribute('aria-pressed',String(value));$('pause').setAttribute('aria-label',value?'Resume driving':'Pause driving');
    updateHud(inputState());
    if(value)$('resume').focus();else canvas.focus({preventScroll:true});
  }
  function resetCar(nextZone = zone) {
    zone=nextZone;const spawn=spawns[zone];car=createCar(spawn.x,spawn.y,spawn.angle);lastWheels=null;particles.length=0;releaseControls();
    document.querySelectorAll('[data-zone]').forEach(button=>{const active=button.dataset.zone===zone;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
    if(paused)setPause(false);canvas.focus({preventScroll:true});notify(zone==='lot'?'Back at the lot. Plenty of room.':'The circuit is all yours.');
  }
  function setOverview() { overview=!overview;$('map-toggle').setAttribute('aria-pressed',String(overview));$('map-toggle').setAttribute('aria-label',overview?'Follow the car':'Show full park overview');canvas.focus({preventScroll:true}); }
  function openHelp() { helpWasPaused=paused;paused=true;releaseControls();$('help-dialog').showModal(); }
  function closeHelp() { $('help-dialog').close(); }
  $('help-dialog').addEventListener('close',()=>{paused=helpWasPaused;releaseControls();if(!paused)canvas.focus({preventScroll:true});});
  document.querySelectorAll('[data-zone]').forEach(button=>button.addEventListener('click',()=>resetCar(button.dataset.zone)));
  $('pause').addEventListener('click',()=>setPause(!paused));$('resume').addEventListener('click',()=>setPause(false));
  $('reset').addEventListener('click',()=>resetCar());$('map-toggle').addEventListener('click',setOverview);
  $('help').addEventListener('click',openHelp);$('close-help').addEventListener('click',closeHelp);$('lets-drive').addEventListener('click',closeHelp);
  $('clear-tracks').addEventListener('click',()=>{r.clearRect(0,0,W,H);lastWheels=null;particles.length=0;for(const c of cones){c.x=c.homeX;c.y=c.homeY;c.vx=0;c.vy=0;c.down=false;}notify('Fresh asphalt. A clean slate.');canvas.focus({preventScroll:true});});
  const drivingKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Space']);
  window.addEventListener('keydown',event=>{
    if(event.metaKey||event.ctrlKey||event.altKey||$('help-dialog').open)return;
    const field = event.target.closest('input,textarea,select,[contenteditable=true]');
    if (field) {
      if (event.code === 'Escape') { event.preventDefault(); canvas.focus({preventScroll:true}); return; }
      if (field.type !== 'range') return;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','Space'].includes(event.code)) return;
    }
    if (event.code === 'KeyT') { event.preventDefault(); if (!event.repeat) tuning.toggle(); return; }
    // Keep Space/Enter activation on focused controls; driving arrows still work anywhere.
    if(event.code==='Space' && event.target.closest('button,a'))return;
    if(drivingKeys.has(event.code)){event.preventDefault();if(!paused)keys.add(event.code);return;}
    if(event.repeat)return;
    if(event.code==='KeyR'){event.preventDefault();resetCar();}
    if(event.code==='Escape'){event.preventDefault();setPause(!paused);}
    if(event.code==='KeyV'){event.preventDefault();setOverview();}
    if(event.code==='KeyH'){event.preventDefault();openHelp();}
    if(event.code==='KeyM'){event.preventDefault();toggleSound();}
  });
  window.addEventListener('keyup',event=>{keys.delete(event.code);});
  window.addEventListener('blur',()=>{releaseControls();if(driven&&!paused&&!$('help-dialog').open)setPause(true);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseControls();if(driven&&!paused&&!$('help-dialog').open)setPause(true);}lastTime=0;accumulator=0;});
  canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
  document.querySelectorAll('[data-control]').forEach(button=>{
    button.addEventListener('pointerdown',event=>{event.preventDefault();if(paused)return;button.setPointerCapture(event.pointerId);touch.set(event.pointerId,button.dataset.control);button.classList.add('held');});
    const release=event=>{touch.delete(event.pointerId);if(![...touch.values()].includes(button.dataset.control))button.classList.remove('held');};
    button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
    button.addEventListener('contextmenu',event=>event.preventDefault());
  });

  function createAudio() {
    const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return null;
    const ac=new AudioContext(),master=ac.createGain();master.gain.value=0;master.connect(ac.destination);
    const engine=ac.createOscillator(),engine2=ac.createOscillator(),filter=ac.createBiquadFilter(),engineGain=ac.createGain();
    engine.type='sawtooth';engine2.type='triangle';engine.frequency.value=43;engine2.frequency.value=86;
    filter.type='lowpass';filter.frequency.value=360;engineGain.gain.value=.045;
    engine.connect(filter);engine2.connect(filter);filter.connect(engineGain);engineGain.connect(master);engine.start();engine2.start();
    const noiseBuffer=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const samples=noiseBuffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    const noise=ac.createBufferSource();noise.buffer=noiseBuffer;noise.loop=true;
    const tireFilter=ac.createBiquadFilter(),tireGain=ac.createGain();tireFilter.type='bandpass';tireFilter.frequency.value=1100;tireFilter.Q.value=2;tireGain.gain.value=0;
    noise.connect(tireFilter);tireFilter.connect(tireGain);tireGain.connect(master);noise.start();
    return {ac,master,engine,engine2,filter,engineGain,tireGain};
  }
  function toggleSound() {
    try { if(!audio)audio=createAudio();if(!audio){notify('Sound is unavailable in this browser.');return;}
      soundEnabled=!soundEnabled;if(soundEnabled)audio.ac.resume().catch(()=>{});
      $('sound').setAttribute('aria-pressed',String(soundEnabled));$('sound').setAttribute('aria-label',soundEnabled?'Mute sound':'Enable sound');
      canvas.focus({preventScroll:true});
    } catch { notify('Sound is unavailable in this browser.'); }
  }
  $('sound').addEventListener('click',toggleSound);
  function updateAudio(input) {
    if(!audio)return;const t=audio.ac.currentTime;
    audio.master.gain.setTargetAtTime(soundEnabled && !paused && !document.hidden ? .65 : 0,t,.09);
    const rpm=44+car.speed*.30+(input.throttle?16:0);
    audio.engine.frequency.setTargetAtTime(rpm,t,.08);audio.engine2.frequency.setTargetAtTime(rpm*2.012,t,.08);
    audio.filter.frequency.setTargetAtTime(280+car.speed*1.8,t,.1);
    audio.tireGain.gain.setTargetAtTime(car.sliding?Math.min(.045,Math.abs(car.slip)*.08+.005):0,t,.08);
  }

  function update(dt,input) {
    const paved=onRoad(car.x,car.y);step(car,input,dt,paved,tuning.values);collide(car,obstacles,{w:W,h:H});
    if(car.speed>12&&!driven){driven=true;$('playground').classList.add('is-driving');}
    if(car.x>1300&&zone!=='circuit')updateZone('circuit');else if(car.x<1180&&zone!=='lot')updateZone('lot');
    for(const cone of cones){
      const dx=cone.x-car.x,dy=cone.y-car.y,distance=Math.hypot(dx,dy);
      if(distance<27){const nx=distance>.01?dx/distance:1,ny=distance>.01?dy/distance:0;
        cone.x=car.x+nx*28;cone.y=car.y+ny*28;cone.vx=car.vx*.75+nx*45;cone.vy=car.vy*.75+ny*45;cone.down=true;car.vx*=.985;car.vy*=.985;
      }
      cone.x+=cone.vx*dt;cone.y+=cone.vy*dt;cone.vx*=Math.exp(-3*dt);cone.vy*=Math.exp(-3*dt);cone.angle+=(cone.vx+cone.vy)*dt*.015;
      cone.x=clamp(cone.x,15,W-15);cone.y=clamp(cone.y,15,H-15);
    }
    const c=Math.cos(car.angle),n=Math.sin(car.angle);
    const wheels=[{x:car.x-c*15-n*12,y:car.y-n*15+c*12},{x:car.x-c*15+n*12,y:car.y-n*15-c*12}];
    const mark=paved&&car.speed>35&&(car.sliding||(input.brake&&car.forward>50));
    if(mark&&lastWheels){r.lineCap='round';for(let i=0;i<2;i++)line(r,lastWheels[i].x,lastWheels[i].y,wheels[i].x,wheels[i].y,`rgba(22,30,27,${input.handbrake?.29:.19})`,4.2);}
    lastWheels=wheels;
    smokeBudget+=dt;
    if(mark&&smokeBudget>.035&&particles.length<160){smokeBudget=0;for(const wheel of wheels)particles.push({x:wheel.x,y:wheel.y,vx:-car.vx*.07+(random()-.5)*20,vy:-car.vy*.07+(random()-.5)*20,life:1,size:3+random()*4});}
    for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt*.85;p.x+=p.vx*dt;p.y+=p.vy*dt;p.size+=dt*13;if(p.life<=0)particles.splice(i,1);}
  }
  function updateZone(next) {zone=next;document.querySelectorAll('[data-zone]').forEach(button=>{const active=button.dataset.zone===zone;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});}
  function resize() {const rect=canvas.getBoundingClientRect();width=rect.width;height=rect.height;dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  window.addEventListener('resize',resize);
  function updateCamera(dt) {
    const normalZoom=width<760?.84:clamp(height/950,.66,.92);
    const targetZoom=overview?Math.min(width/(W+80),height/(H+80)):normalZoom-car.speed*.00012;
    const interpolation=reducedMotion?30:5;
    camera.zoom=approach(camera.zoom,targetZoom,interpolation,dt);
    const halfW=width/(2*camera.zoom),halfH=height/(2*camera.zoom);
    const tx=overview?W/2:car.x+car.vx*.48,ty=overview?H/2:car.y+car.vy*.48;
    const cx=halfW>W/2?W/2:clamp(tx,halfW,W-halfW),cy=halfH>H/2?H/2:clamp(ty,halfH,H-halfH);
    camera.x=approach(camera.x,cx,interpolation,dt);camera.y=approach(camera.y,cy,interpolation,dt);
  }
  function drawCone(cone){ctx.save();ctx.translate(cone.x,cone.y);ctx.rotate(cone.angle);rounded(ctx,-6+3,-6+4,12,12,2,'#23342335');rounded(ctx,-6,-6,12,12,2,'#d7c8a6');if(cone.down){ctx.fillStyle='#e88b58';ctx.beginPath();ctx.moveTo(-3,-5);ctx.lineTo(12,0);ctx.lineTo(-3,5);ctx.closePath();ctx.fill();line(ctx,4,-2,4,2,'#f0dfc0',2);}else{circle(ctx,0,0,4.7,'#e88b58');circle(ctx,-.7,-.7,2.6,'#edd8ad');circle(ctx,-1,-1,1.4,'#e49561');}ctx.restore();}
  function draw(input) {
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=groundColor;ctx.fillRect(0,0,width,height);
    ctx.translate(width/2,height/2);ctx.scale(camera.zoom,camera.zoom);ctx.translate(-camera.x,-camera.y);
    ctx.drawImage(scenery,0,0);ctx.drawImage(rubber,0,0);
    for(const cone of cones)drawCone(cone);
    for(const p of particles){ctx.globalAlpha=p.life*.15;circle(ctx,p.x,p.y,p.size,'#dce0d2');}ctx.globalAlpha=1;
    // A quiet ground halo makes the small coral car easy to locate.
    circle(ctx,car.x,car.y,34,null,'#e6d9b529',1);
    carArt(ctx,car.x,car.y,car.angle,'#e98156',car.steer,input.brake||input.handbrake,true);
    if(!driven){ctx.save();ctx.translate(car.x,car.y-50);lettering(ctx,'YOU',0,-4,10,'#efe7ce','center');ctx.beginPath();ctx.moveTo(-3,3);ctx.lineTo(3,3);ctx.lineTo(0,7);ctx.closePath();ctx.fill();ctx.restore();}
    if(frame%4===0)updateHud(input);
  }
  function updateHud(input) {
    $('speed').textContent=String(Math.round(car.speed*.29)).padStart(2,'0');
    $('gear').textContent=car.speed<4?'NEUTRAL':car.forward<-5?'REVERSE':input.handbrake?'HANDBRAKE':'RWD';
    $('car-state').textContent=car.speed<4?'Make yourself at home':!onRoad(car.x,car.y)?'Taking the scenic route':car.sliding?'A little sideways':zone==='lot'?'Room to play':'Find your own line';
    $('status-dot').classList.toggle('sliding',car.sliding);
    tuning.updateSlip(car.slip);
    mctx.clearRect(0,0,200,136);mctx.drawImage(miniBackground,0,0);
    if(!overview){mctx.strokeStyle='#6e80662e';mctx.lineWidth=1;mctx.strokeRect((camera.x-width/2/camera.zoom)/W*200,(camera.y-height/2/camera.zoom)/H*136,width/camera.zoom/W*200,height/camera.zoom/H*136);}
    const mx=car.x/W*200,my=car.y/H*136;
    circle(mctx,mx,my,6,'#d87b4b25');circle(mctx,mx,my,2.6,'#cf7149');
    line(mctx,mx,my,mx+Math.cos(car.angle)*6,my+Math.sin(car.angle)*6,'#cf7149',1.5);
  }
  function tick(time) {
    const dt=lastTime?Math.min((time-lastTime)/1000,.06):1/60;lastTime=time;const input=inputState();
    if(!paused){accumulator+=dt;while(accumulator>=1/120){update(1/120,input);accumulator-=1/120;}}else accumulator=0;
    updateCamera(dt);updateAudio(input);draw(input);frame++;requestAnimationFrame(tick);
  }
  createWorld();resize();
  const tuning = window.DriftTuner.create({
    onToggle(open) {
      resize();
      if (!open) { releaseControls(); (paused ? $('resume') : canvas).focus({preventScroll:true}); }
    },
    onMessage: notify,
    onTextFocus: releaseControls
  });
  new ResizeObserver(resize).observe(canvas);
  camera.zoom=width<760?.84:clamp(height/950,.66,.92);
  camera.x=clamp(car.x,width/2/camera.zoom,W-width/2/camera.zoom);camera.y=clamp(car.y,height/2/camera.zoom,H-height/2/camera.zoom);
  requestAnimationFrame(tick);
})();
