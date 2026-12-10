'use strict';

const $ = (id) => document.getElementById(id);
const fa = new Intl.NumberFormat('fa-IR', {useGrouping:false});
const noteNames = ['دو','ر','می','فا','سل','لا','سی'];
const natural = [0,2,4,5,7,9,11];
const accidentals = {'0':'', '100':' دیز', '-100':' بمل', '50':' سری', '-50':' کرن', '150':' دیز و سری', '-150':' بمل و کرن', '200':' دوبل‌دیز', '-200':' دوبل‌بمل'};
const shur = [0,150,300,500,700,800,1000];
const shurKoron = [0,150,300,500,650,800,1000];
const major = [0,200,400,500,700,900,1100];
const homayun = [0,150,400,500,700,800,1000];
const modes = {
  shur: ['شور',4,shur,'درجهٔ پنجم در برخی گوشه‌ها کرن و در برخی بکار است.'],
  mahur: ['ماهور',0,major,'الگوی مرجع ماهور. بعضی گوشه‌ها، مانند دلکش، فواصل متغیر دارند.'],
  homayun: ['همایون',0,homayun,'مجموعهٔ نت‌های مرجع خانوادهٔ همایون و بیات اصفهان.'],
  segah: ['سه‌گاه',0,[0,150,350,500,700,850,1000],'در این نمونه، می‌کرن نت محوری سه‌گاه است و جدول از دو شروع می‌شود.'],
  chahargah: ['چهارگاه',0,[0,150,400,500,700,850,1100],'در این الگو درجهٔ دوم و ششم کرن‌اند.'],
  nava: ['نوا',1,shur,'مجموعهٔ پرده‌های مشترک با شور. پیش‌فرض این جدول، پرده‌های شورِ ر برای نوای سل است.'],
  rast: ['راست‌پنجگاه',0,major,'الگوی پایه با ماهور مشترک است. فواصل بعضی گوشه‌ها تغییر می‌کنند.'],
  abuata: ['ابوعطا',4,shur,'آواز خانوادهٔ شور، با پرده‌های مشترک در این کوک.'],
  tork: ['بیات ترک',4,shur,'آواز خانوادهٔ شور، با پرده‌های مشترک در این کوک.'],
  afshari: ['افشاری',4,shurKoron,'آواز خانوادهٔ شور. در این الگو درجهٔ پنجمِ الگوی مادر کرن است.'],
  dashti: ['دشتی',4,shur,'آواز خانوادهٔ شور. نت متغیر را می‌توان برای اجرای موردنظر با تنظیم سِنت جابه‌جا کرد.'],
  esfahan: ['بیات اصفهان',4,[0,100,300,500,650,900,1000],'آواز خانوادهٔ همایون. الگوی سل همان مجموعهٔ پرده‌های همایونِ دو است.']
};
const presets = {
  tar: [['دو · سل · دو', ['C4','G3','C3'],['جفت سفید','جفت زرد','جفت بم']],['شورِ سل · نمونهٔ ردیف', ['C4','G3','C4','F3'],['جفت سفید','جفت زرد','مشتاق','بم']]],
  setar: [['دو · سل · دو · دو',['C4','G3','C4','C3']],['شورِ سل · نمونهٔ ردیف',['C4','G3','C4','F3']]],
  kamanche: [['سل · ر · لا · می',['G3','D4','A4','E5']],['می · لا · می · لا',['E3','A3','E4','A4']]],
  violin: [['سل · ر · لا · می',['G3','D4','A4','E5']]]
};

const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
const value = (id, fallback, min, max) => {
  const raw = $(id).valueAsNumber;
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
};
const a4 = () => value('a4',440,415,466);
const micro = () => value('micro',50,25,75);
const hertz = (cents) => a4() * 2 ** ((cents - 6900) / 1200);
const pitchCents = (frequency) => 6900 + 1200 * Math.log2(frequency / a4());
const pitch = (letter, octave, accidental = 0) => {
  const delta = Math.abs(accidental) === 50 ? Math.sign(accidental) * micro() : accidental;
  return {cents:100 * (12 * (octave + 1) + natural[letter]) + delta,
    name: noteNames[letter] + (accidentals[accidental] ?? ''), octave};
};
const presetTone = (note) => ['CDEFGAB'.indexOf(note[0]), Number(note[1]), 0];
let stringNotes = [];
let stringLabels = [];
let selected = null;
let adjustments = new Map();
let displayed = null;
let stream, context, source, analyser, output, frame, detect;
let micBusy = false;
let referenceUntil = 0;
let oscillator = null;
let samples = [];
let lastPitchAt = -Infinity;
const holdMs = 2400;
let lastRead = 0;
let animationId;
let settingsKey = '';

function option(label, value) { return new Option(label, value); }
function scaleNotes() {
  const [,, intervals] = modes[$('mode').value];
  const base = Number($('root').value);
  const octave = Number($('octave').value);
  return intervals.map((interval, i) => {
    const letter = (base + i) % 7;
    const oct = octave + Math.floor((base + i) / 7);
    const step = $('mode').value === 'shur' && i === 4 ? Number($('variant').value) : interval;
    const accidental = natural[base] * 100 + step - (natural[letter] + 12 * (oct - octave)) * 100;
    return pitch(letter, oct, accidental);
  });
}
function noteCard(host, group, index, tone, caption) {
  const button = document.createElement('button');
  const title = document.createElement('strong');
  const sub = document.createElement('span');
  const freq = document.createElement('small');
  title.textContent = tone.name + ' ' + fa.format(tone.octave);
  sub.textContent = caption;
  const key = group + index;
  freq.textContent = fa.format(hertz(tone.cents + (adjustments.get(key) ?? 0)).toFixed(1)) + ' هرتز';
  button.append(title, sub, freq);
  button.setAttribute('aria-pressed', String(selected === key));
  button.onclick = () => { selected = selected === key ? null : key; refreshTargets(); };
  host.append(button);
}
function target() {
  if (!selected) return null;
  const i = Number(selected.slice(1));
  const tone = selected[0] === 's' ? pitch(...stringNotes[i]) : scaleNotes()[i];
  return {...tone, cents:tone.cents + (adjustments.get(selected) ?? 0)};
}
function refreshTargets() {
  const [title,,, description] = modes[$('mode').value];
  $('scaleTitle').textContent = 'نت‌های مرجع ' + title;
  $('modeText').textContent = description;
  $('variantRow').hidden = $('mode').value !== 'shur';
  $('degrees').replaceChildren();
  scaleNotes().forEach((note,i) => noteCard($('degrees'),'d',i,note,'درجهٔ ' + fa.format(i+1)));
  $('strings').replaceChildren();
  stringNotes.forEach((note,i) => noteCard($('strings'),'s',i,pitch(...note),stringLabels[i]));
  $('unlock').hidden = !selected;
  $('offset').disabled = !selected;
  $('offset').value = adjustments.get(selected) ?? 0;
  const locked = target();
  $('targetNote').textContent = locked ? 'هدف ثابت · ' + noteLabel(locked) + ' · ' + hertz(locked.cents).toFixed(1) + ' Hz' : 'هدف خودکار · نزدیک‌ترین نت';
  resetReading();
  if (stream) setStatus(waitingMessage());
}
function loadPreset() {
  const instrument = $('instrument').value;
  const entry = presets[instrument]?.[Number($('preset').value)];
  stringNotes = entry ? entry[1].map(presetTone) : [];
  stringLabels = entry?.[2] ?? stringNotes.map((_,i) => 'سیم ' + fa.format(i+1));
  if (selected?.startsWith('s')) selected = null;
  for (const key of adjustments.keys()) if (key.startsWith('s')) adjustments.delete(key);
  $('edits').replaceChildren();
  stringNotes.forEach((note,i) => {
    const row = document.createElement('div');
    [
      noteNames.map((name,j) => [name,j]),
      [['بکار',0],['بمل',-100],['دیز',100],['کرن',-50],['سری',50]],
      [2,3,4,5,6].map((oct) => [fa.format(oct),oct])
    ].forEach((choices,j) => {
      const field = document.createElement('select');
      const index = [0,2,1][j];
      field.setAttribute('aria-label', stringLabels[i] + '، ' + ['نت','علامت','اکتاو'][j]);
      field.replaceChildren(...choices.map(([label, val]) => option(label,val)));
      field.value = note[index];
      field.onchange = () => {
        note[index] = Number(field.value);
        adjustments.delete('s'+i);
        refreshTargets();
      };
      row.append(field);
    });
    $('edits').append(row);
  });
  refreshTargets();
}
function chooseInstrument() {
  const items = presets[$('instrument').value] ?? [];
  $('stringSection').hidden = !items.length;
  $('preset').replaceChildren(...items.map(([name],i) => option(name,i)));
  loadPreset();
}

function automaticTone(cents) {
  const octave = Math.floor(cents / 1200) - 1;
  const candidates = [];
  const preferSori = $('spelling').value === 'sori';
  for (let o = octave - 1; o <= octave + 1; o++) {
    if ($('auto').value === 'mode') {
      scaleNotes().forEach((note) => {
        const shift = o - Number($('octave').value);
        candidates.push({...note, cents:note.cents + shift * 1200, octave:note.octave + shift});
      });
      continue;
    }
    for (let letter=0; letter<7; letter++) {
      candidates.push({...pitch(letter,o), priority:0});
      candidates.push({...pitch(letter,o,preferSori ? 100 : -100),priority:1});
      if ($('auto').value === 'quarter') {
        candidates.push({...pitch(letter,o,preferSori ? 50 : -50),priority:2});
        candidates.push({...pitch(letter,o,preferSori ? -50 : 50),priority:3});
      }
    }
  }
  return candidates.reduce((best,note) => {
    const distance = Math.abs(note.cents - cents);
    const old = Math.abs(best.cents - cents);
    return distance < old - 0.001 || (Math.abs(distance-old) < 0.001 && note.priority < best.priority) ? note : best;
  });
}
function setStatus(message) { if ($('status').textContent !== message) $('status').textContent = message; }
const noteLabel = (tone) => tone.name + ' ' + fa.format(tone.octave);
function waitingMessage() {
  return selected ? 'سیم یا نت هدف را بزن.' : 'برای بررسی کوک، یک نت را بزن.';
}
function resetReading() {
  lastPitchAt = -Infinity;
  samples = [];
  blankReading();
}
function blankReading() {
  displayed = null;
  $('tone').disabled = !selected;
  $('note').textContent = '—';
  $('freq').textContent = '— Hz';
  $('cents').textContent = '— cent';
  $('needle').classList.remove('active');
  $('cents').classList.remove('good');
  const verdict = $('verdict');
  verdict.hidden = true;
  verdict.classList.remove('held');
  $('needle').style.setProperty('--angle','0deg');
}
function readPitch(time) {
  if (!analyser) return;
  animationId = requestAnimationFrame(readPitch);
  if (time - lastRead < 15) return;
  lastRead = time;
  analyser.getFloatTimeDomainData(frame);
  drawWave(time < referenceUntil ? null : frame);
  if (time < referenceUntil) return;
  const frequency = detect(frame);
  if (!frequency) {
    samples = [];
    if (time - lastPitchAt < holdMs) {
      $('needle').classList.remove('active');
      $('verdict').classList.add('held');
      setStatus('آخرین اندازه‌گیری · دوباره نت را بزن.');
    } else {
      blankReading();
      setStatus(waitingMessage());
    }
    return;
  }

  lastPitchAt = time;
  const cents = pitchCents(frequency);
  if (samples.length && Math.abs(samples.at(-1) - cents) > 18) samples = [];
  samples.push(cents);
  if (samples.length > 3) samples.shift();
  const sorted = [...samples].sort((a,b) => a-b);
  const middle = Math.floor(sorted.length / 2);
  const measured = sorted.length === 2 ? (sorted[0] + sorted[1]) / 2 : sorted[middle];
  const nearest = automaticTone(measured);
  const locked = target();
  const tone = locked ?? nearest;
  const diff = measured - tone.cents;
  displayed = tone;
  $('tone').disabled = false;
  $('note').textContent = noteLabel(locked && Math.abs(diff) <= 35 ? locked : nearest);
  $('freq').textContent = hertz(measured).toFixed(1) + ' Hz';
  $('cents').textContent = (diff >= 0.05 ? '+' : '') + (Math.abs(diff)<0.05 ? '0.0' : diff.toFixed(1)) + ' cent';
  const inTune = Math.abs(diff) <= 3;
  const verdict = $('verdict');
  const label = inTune ? 'کوک است' : diff < 0 ? 'بم است' : 'زیر است';
  if (verdict.textContent !== label) verdict.textContent = label;
  verdict.hidden = false;
  verdict.classList.toggle('good', inTune);
  verdict.classList.remove('held');
  $('cents').classList.toggle('good', inTune);
  $('needle').classList.add('active');
  $('needle').style.setProperty('--angle', Math.max(-85,Math.min(85,diff*1.7))+'deg');
  const reference = locked ? 'هدف ثابت' : 'نزدیک‌ترین نت';
  const advice = inTune ? '' : Math.abs(diff) > 150 ? ' · سیم و اکتاو را بررسی کن' :
    diff < 0 ? ' · زیرترش کن' : ' · بم‌ترش کن';
  setStatus(reference + ' · ' + noteLabel(tone) + advice);
}

function drawWave(data) {
  const canvas = $('wave');
  const width = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio));
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (!height) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const g = canvas.getContext('2d');
  g.clearRect(0,0,width,height);
  g.strokeStyle = data ? '#88dfb7' : '#39564b';
  g.lineWidth = devicePixelRatio;
  g.beginPath();
  for (let i=0; i<180; i++) {
    const x = width*i/179;
    const y = height*(0.5 - (data ? Math.max(-1,Math.min(1,data[data.length - 900 + i*5]*3))*0.43 : 0));
    if (i===0) g.moveTo(x,y); else g.lineTo(x,y);
  }
  g.stroke();
}
async function devices() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default');
  const current = $('device').value;
  $('device').replaceChildren(option('ورودی پیش‌فرض دستگاه',''),...list.map((d,i) => option(d.label || ('میکروفون ' + fa.format(i+1)),d.deviceId)));
  if (list.some((item) => item.deviceId === current)) $('device').value=current;
}
function stopMic() {
  cancelAnimationFrame(animationId);
  stream?.getTracks().forEach((track) => track.stop());
  source?.disconnect();
  analyser?.disconnect();
  output?.disconnect();
  stream = source = analyser = output = null;
  samples = [];
  $('live').classList.remove('active');
  $('live').textContent = 'میکروفون خاموش';
  $('mic').textContent = 'روشن کردن میکروفون';
  drawWave(null);
  refreshTargets();
  setStatus('برای شروع، میکروفون را روشن کن.');
}
async function getContext() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error('AudioContext');
  context ??= new Audio();
  if (context.state !== 'running') await context.resume();
  return context;
}
async function startMic() {
  if (micBusy) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('میکروفون در این صفحه در دسترس نیست. سایت را در مرورگر با HTTPS باز کن.');
    return;
  }
  const chosen = $('device').value;
  micBusy = true;
  $('mic').disabled = $('device').disabled = true;
  if (stream) stopMic();
  setStatus('در انتظار دسترسی به میکروفون…');
  try {
    await getContext();
    stream = await navigator.mediaDevices.getUserMedia({audio:{
      ...(chosen ? {deviceId:{exact:chosen}} : {}), channelCount:1,
      echoCancellation:false, noiseSuppression:false, autoGainControl:false
    }});
    const track = stream.getAudioTracks()[0];
    track.addEventListener('ended', () => {
      if (stream?.getAudioTracks()[0] !== track) return;
      stopMic();
      setStatus('اتصال میکروفون قطع شد. ورودی را دوباره انتخاب کن.');
    });
    source = context.createMediaStreamSource(stream);
    analyser = context.createAnalyser();
    analyser.fftSize = Math.max(4096, 2 ** Math.ceil(Math.log2(context.sampleRate * 0.078)));
    frame = new Float32Array(analyser.fftSize);
    detect = makeLiveDetector(context.sampleRate);
    output = context.createGain();
    output.gain.value = 0;
    source.connect(analyser).connect(output).connect(context.destination);
    if (context.state !== 'running') await context.resume();
    setStatus(waitingMessage());
    $('mic').textContent = 'خاموش کردن میکروفون';
    $('live').textContent = 'در حال شنیدن';
    $('live').classList.add('active');
    animationId = requestAnimationFrame(readPitch);
    devices().catch(() => {});
  } catch (error) {
    stopMic();
    setStatus(error.name === 'NotAllowedError' ? 'اجازهٔ میکروفون را در تنظیمات مرورگر فعال کن.' :
      error.name === 'NotFoundError' || error.name === 'OverconstrainedError' ? 'ورودی انتخاب‌شده در دسترس نیست. میکروفون دیگری انتخاب کن.' :
      'میکروفون باز نشد. اتصال ورودی و تنظیمات مرورگر را بررسی کن.');
  } finally {
    micBusy = false;
    $('mic').disabled = $('device').disabled = false;
  }
}

$('mic').onclick = () => stream ? stopMic() : startMic();
$('device').onchange = () => { if (stream) startMic(); };
navigator.mediaDevices?.addEventListener?.('devicechange', () => devices().catch(() => {}));
navigator.mediaDevices?.enumerateDevices?.().then(devices).catch(() => {});
$('tone').onclick = async () => {
  const chosen = target() ?? displayed;
  if (!chosen) return;
  const hz = hertz(chosen.cents);
  try {
    const audio = await getContext();
    if (oscillator) oscillator.stop();
    const tone = audio.createOscillator();
    oscillator = tone;
    tone.onended = () => { if (oscillator === tone) oscillator = null; };
    const envelope = audio.createGain();
    const start = audio.currentTime;
    tone.frequency.value = hz;
    envelope.gain.setValueAtTime(0.001,start);
    envelope.gain.exponentialRampToValueAtTime(0.16,start+0.07);
    envelope.gain.exponentialRampToValueAtTime(0.001,start+0.95);
    tone.connect(envelope).connect(audio.destination);
    tone.start();
    tone.stop(start+1);
    referenceUntil = performance.now() + 1350;
    resetReading();
    setStatus('نت هدف در حال پخش است…');
    setTimeout(() => {
      if (performance.now() >= referenceUntil && !stream) setStatus('برای اندازه‌گیری، میکروفون را روشن کن.');
    }, 1400);
  } catch {
    setStatus('پخش صدا در این مرورگر در دسترس نیست.');
  }
};
$('mode').replaceChildren(
  ...[['دستگاه‌ها',Object.entries(modes).slice(0,7)],['آوازها',Object.entries(modes).slice(7)]].map(([label,items]) => {
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...items.map(([id,[name]]) => option(name,id)));
    return group;
  })
);
$('root').replaceChildren(...noteNames.map((name,index) => option(name,index)));
$('root').value = modes.shur[1];
$('mode').onchange = () => {
  $('root').value = modes[$('mode').value][1];
  if (selected?.startsWith('d')) selected = null;
  for (const key of adjustments.keys()) if (key.startsWith('d')) adjustments.delete(key);
  refreshTargets();
};
$('instrument').onchange = chooseInstrument;
$('preset').onchange = loadPreset;
$('unlock').onclick = () => { selected = null; refreshTargets(); };
$('offset').onchange = () => {
  if (selected) adjustments.set(selected,value('offset',0,-49,49));
  refreshTargets();
};
for (const [id, fallback,min,max] of [['a4',440,415,466],['micro',50,25,75]]) {
  $(id).onchange = () => { $(id).value=value(id,fallback,min,max); refreshTargets(); };
}
for (const id of ['root','octave','variant','auto','spelling']) $(id).onchange = refreshTargets;

for (let i=-12;i<=12;i++) {
  const tick = document.createElement('i');
  tick.style.setProperty('--angle',(i*7)+'deg');
  $('ticks').append(tick);
}
const clock = new Intl.DateTimeFormat('fa-IR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const calendars = [
  ['شمسی', new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'medium'})],
  ['قمری', new Intl.DateTimeFormat('fa-IR-u-ca-islamic',{dateStyle:'medium'})],
  ['میلادی', new Intl.DateTimeFormat('fa-IR-u-ca-gregory',{dateStyle:'medium'})]
];
function time() {
  const now = new Date();
  $('clock').textContent = clock.format(now);
  const key = now.toDateString();
  if (key === settingsKey) return;
  settingsKey = key;
  $('dates').textContent = calendars.map(([name,formatter]) => formatter.format(now) + ' ' + name).join(' · ');
}
time();
setInterval(time,1000);
chooseInstrument();
drawWave(null);
window.addEventListener('pagehide',stopMic);
