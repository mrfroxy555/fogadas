/* Százalék Kvíz – egyszerű, tiszta vanilla JS implementáció.
   - Első 5 kérdés: 4 válaszlehetőség (MC)
   - Utána: beírós (százalék) – toleranciával
   - Minden helyes válasz után: Kiszállás lehetősége
   - Új játék: igyekszik elkerülni az előző játékban használt kérdéseket (localStorage)
*/

const el = {
  screenSetup: document.getElementById('screenSetup'),
  screenGame: document.getElementById('screenGame'),

  amount: document.getElementById('amount'),
  amountRange: document.getElementById('amountRange'),
  btnStart: document.getElementById('btnStart'),
  btnHow: document.getElementById('btnHow'),
  btnNewGame: document.getElementById('btnNewGame'),

  qIndex: document.getElementById('qIndex'),
  qTotal: document.getElementById('qTotal'),
  multiplier: document.getElementById('multiplier'),
  money: document.getElementById('money'),

  questionText: document.getElementById('questionText'),
  questionHint: document.getElementById('questionHint'),
  adminReveal: document.getElementById('adminReveal'),
  answers: document.getElementById('answers'),

  afterAnswer: document.getElementById('afterAnswer'),
  feedback: document.getElementById('feedback'),
  btnNext: document.getElementById('btnNext'),
  btnCashOut: document.getElementById('btnCashOut'),
  btnGiveUp: document.getElementById('btnGiveUp'),

  dialog: document.getElementById('dialog'),
  dialogTitle: document.getElementById('dialogTitle'),
  dialogBody: document.getElementById('dialogBody'),
  dialogClose: document.getElementById('dialogClose'),

  btnAdmin: document.getElementById('btnAdmin'),
  adminDialog: document.getElementById('adminDialog'),
  adminPassword: document.getElementById('adminPassword'),
  adminCancel: document.getElementById('adminCancel'),
  adminSubmit: document.getElementById('adminSubmit')
};

/** @type {{startingAmount:number, currentAmount:number, questionPos:number, questions:any[], canProceed:boolean, usedIds:Set<string>}} */
let state = null;

const LS_LAST_USED = 'percentquiz:lastUsedQuestionIds:v1';
const SS_ADMIN = 'percentquiz:adminUnlocked:v1';
let adminUnlocked = false;

function clamp(n, min, max){ return Math.min(max, Math.max(min, n)); }

function formatFt(n){
  const rounded = Math.round(n);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }

async function animateNumber(element, from, to, durationMs = 450){
  const start = performance.now();
  const diff = to - from;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  while(true){
    const now = performance.now();
    const t = clamp((now - start) / durationMs, 0, 1);
    const v = from + diff * easeOut(t);
    element.textContent = formatFt(v);
    if(t >= 1) break;
    await sleep(16);
  }
}

function shuffle(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

function getLastUsedSet(){
  try{
    const raw = localStorage.getItem(LS_LAST_USED);
    if(!raw) return new Set();
    const parsed = JSON.parse(raw);
    if(!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map(String));
  }catch{ return new Set(); }
}

function setLastUsed(ids){
  try{
    localStorage.setItem(LS_LAST_USED, JSON.stringify(Array.from(ids)));
  }catch{ /* ignore */ }
}

function pickQuestions(pool, count, avoid){
  const candidates = pool.filter(q => !avoid.has(q.id));
  const base = (candidates.length >= count) ? candidates : pool;
  return shuffle(base).slice(0, count);
}

function normalizePercentInput(s){
  return String(s)
    .trim()
    .replace('%','')
    .replace(',', '.')
    .replace(/\s+/g,'');
}

function parsePercent(s){
  const v = Number(normalizePercentInput(s));
  return Number.isFinite(v) ? v : null;
}

function getMultiplierForPos(pos){
  // pos: 0-index
  if(pos < 5) return 1.1 + 0.1 * pos; // 1.1 .. 1.5
  // beírós résznél nagyobb növekedés
  return 1.8 + 0.35 * (pos - 5);     // 1.8, 2.15, 2.5, ...
}

function openDialog(title, body){
  el.dialogTitle.textContent = title;
  el.dialogBody.textContent = body;
  if(typeof el.dialog.showModal === 'function') el.dialog.showModal();
  else alert(`${title}\n\n${body}`);
}

function closeDialog(){
  try{ el.dialog.close(); }catch{ /* ignore */ }
}

function openAdminDialog(){
  if(typeof el.adminDialog?.showModal === 'function'){
    el.adminPassword.value = '';
    el.adminDialog.showModal();
    setTimeout(() => el.adminPassword.focus(), 0);
  }else{
    const pw = prompt('Admin jelszó:');
    if(pw === 'admin') enableAdmin();
    else openDialog('Hiba', 'Hibás jelszó.');
  }
}

function closeAdminDialog(){
  try{ el.adminDialog.close(); }catch{ /* ignore */ }
}

function enableAdmin(){
  adminUnlocked = true;
  try{ sessionStorage.setItem(SS_ADMIN, '1'); }catch{ /* ignore */ }
  openDialog('Admin mód', 'Admin mód aktiválva – a helyes válaszok megjelennek a kérdés alatt.');
  if(!el.screenGame.classList.contains('hidden') && state) renderQuestion();
}

function adminRevealForQuestion(q){
  if(!adminUnlocked) return null;

  if(q.type === 'mc'){
    const correct = q.options[q.answerIndex];
    return `Admin: helyes válasz: ${correct}`;
  }

  const tol = (typeof q.tolerance === 'number') ? q.tolerance : 1;
  const unit = q.unit || '%';
  const tolText = tol === 0 ? '' : ` (±${tol}${unit})`;
  return `Admin: helyes válasz: ${q.answer}${unit}${tolText}`;
}

// --- Kérdésbank (MC) ---
const MC_QUESTIONS = [
  {
    id: 'mc-earth-water-71',
    question: 'A Föld felszínének körülbelül hány százalékát borítja víz?',
    hint: 'Kerekített, általánosan idézett érték.',
    options: ['51%', '61%', '71%', '81%'],
    answerIndex: 2
  },
  {
    id: 'mc-atmosphere-n2-78',
    question: 'A Föld légkörének kb. hány százaléka nitrogén?',
    hint: 'A második leggyakoribb a oxigén (~21%).',
    options: ['68%', '78%', '88%', '98%'],
    answerIndex: 1
  },
  {
    id: 'mc-atmosphere-o2-21',
    question: 'A Föld légkörének kb. hány százaléka oxigén?',
    hint: 'A nitrogén után a leggyakoribb.',
    options: ['11%', '21%', '31%', '41%'],
    answerIndex: 1
  },
  {
    id: 'mc-human-water-60',
    question: 'Az emberi test tömegének nagyjából hány százaléka víz (felnőtt, átlagosan)?',
    hint: 'Érték függ kortól/nemtől, itt egy tipikus átlag.',
    options: ['40%', '50%', '60%', '70%'],
    answerIndex: 2
  },
  {
    id: 'mc-sahara-africa-31',
    question: 'Afrika területének kb. hány százalékát teszi ki a Szahara?',
    hint: 'Durva közelítés.',
    options: ['11%', '21%', '31%', '41%'],
    answerIndex: 2
  },
  {
    id: 'mc-ocean-pacific-46',
    question: 'A Föld óceánfelszínének kb. hány százaléka a Csendes-óceán?',
    hint: 'A legnagyobb óceán.',
    options: ['26%', '36%', '46%', '56%'],
    answerIndex: 2
  },
  {
    id: 'mc-blood-plasma-55',
    question: 'A vér térfogatának kb. hány százaléka plazma?',
    hint: 'Közelítő érték.',
    options: ['35%', '45%', '55%', '65%'],
    answerIndex: 2
  },
  {
    id: 'mc-co2-atm-004',
    question: 'A légkör szén-dioxid (CO₂) aránya kb. hány százalék?',
    hint: 'Nagyságrendileg néhány század százalék.',
    options: ['0,04%', '0,4%', '4%', '0,004%'],
    answerIndex: 0
  },
  {
    id: 'mc-earth-land-29',
    question: 'A Föld felszínének kb. hány százaléka szárazföld?',
    hint: 'A víz arányának kiegészítője.',
    options: ['19%', '29%', '39%', '49%'],
    answerIndex: 1
  },
  {
    id: 'mc-moon-size-27',
    question: 'A Hold átmérője kb. hány százaléka a Föld átmérőjének?',
    hint: 'Közelítő érték.',
    options: ['17%', '27%', '37%', '47%'],
    answerIndex: 1
  }
];

// --- Kérdésbank (beírós) ---
// Tolerancia: ha nincs megadva, alapértelmezetten ±1
const INPUT_QUESTIONS = [
  {
    id: 'in-salt-ocean-35',
    question: 'A világtenger átlagos sótartalma kb. hány ezrelék (‰)?',
    hint: 'Add meg a számot (például: 35).',
    answer: 35,
    tolerance: 1,
    unit: '‰'
  },
  {
    id: 'in-gold-pure-24k-100',
    question: 'Elméletben a 24 karátos arany tisztasága hány százalék?',
    hint: 'Add meg a számot (például: 100).',
    answer: 100,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-eu-comm-vote-55',
    question: 'Az EU Tanácsában a minősített többség egyik küszöbe a tagállamok hány százaléka? (kerekítve)',
    hint: 'A „55%” szabályra gondolj.',
    answer: 55,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-vat-hu-27',
    question: 'Magyarország általános ÁFA kulcsa hány százalék?',
    hint: 'Add meg a számot.',
    answer: 27,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-atmosphere-argon-093',
    question: 'A Föld légkörének argon tartalma kb. hány százalék?',
    hint: 'Tizedes is lehet (például: 0.93).',
    answer: 0.93,
    tolerance: 0.15,
    unit: '%'
  },
  {
    id: 'in-atmosphere-co2-004',
    question: 'A légkör CO₂ aránya kb. hány százalék? (nagyságrendileg)',
    hint: 'Add meg tizedes törtben (például: 0.04).',
    answer: 0.04,
    tolerance: 0.02,
    unit: '%'
  },
  {
    id: 'in-sun-mass-9986',
    question: 'A Nap tömege kb. hány százaléka a Naprendszer teljes tömegének?',
    hint: 'Nagyon nagy részét adja. Add meg kerekítve.',
    answer: 99.86,
    tolerance: 0.2,
    unit: '%'
  },
  {
    id: 'in-water-salt-0',
    question: 'A desztillált víz oldott sótartalma ideális esetben kb. hány százalék?',
    hint: 'Add meg a számot.',
    answer: 0,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-earth-core-55',
    question: 'A Föld sugarának kb. hány százalékáig terjed a mag (a középponttól mérve)? (durva közelítés)',
    hint: 'Kerekített érték is elfogadott.',
    answer: 55,
    tolerance: 5,
    unit: '%'
  },
  {
    id: 'in-chess-board-50',
    question: 'Egy sakktábla mezőinek hány százaléka fehér?',
    hint: 'Add meg a számot.',
    answer: 50,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-pi-approx-314',
    question: 'A π értékét kb. 3,14-nek szokás venni. Ez százalékban mennyi (3,14 × 100)?',
    hint: 'Add meg a számot.',
    answer: 314,
    tolerance: 0,
    unit: '%'
  },
  {
    id: 'in-human-brain-fat-60',
    question: 'A száraz agyszövet kb. hány százaléka zsír (nagyságrendileg)?',
    hint: 'Kerekített érték.',
    answer: 60,
    tolerance: 10,
    unit: '%'
  }
];

function buildGameQuestions(){
  const avoid = getLastUsedSet();

  const firstFive = pickQuestions(MC_QUESTIONS, 5, avoid).map(q => ({...q, type:'mc'}));

  // legyen legalább még 10 kérdés beírósból (ha van)
  const restCount = Math.min(10, INPUT_QUESTIONS.length);
  const rest = pickQuestions(INPUT_QUESTIONS, restCount, avoid).map(q => ({...q, type:'input'}));

  const questions = [...firstFive, ...rest];
  // elmentjük majd a játék végén (vagy azonnal) a most kiválasztottakat
  const used = new Set(questions.map(q => q.id));

  return { questions, used };
}

function validateStartingAmount(){
  const v = Number(el.amount.value);
  if(!Number.isFinite(v)) return { ok:false, value:null, msg:'Adj meg egy számot.' };
  if(v < 100 || v > 10000) return { ok:false, value:null, msg:'Az összeg 100 és 10 000 Ft között lehet.' };
  return { ok:true, value: Math.round(v), msg:'' };
}

function showSetup(){
  el.screenGame.classList.add('hidden');
  el.screenSetup.classList.remove('hidden');
}

function showGame(){
  el.screenSetup.classList.add('hidden');
  el.screenGame.classList.remove('hidden');
}

function resetAnswerArea(){
  el.answers.innerHTML = '';
  el.afterAnswer.classList.add('hidden');
  el.feedback.textContent = '';
  el.feedback.className = 'feedback';
  el.adminReveal.textContent = '';
  el.adminReveal.classList.add('hidden');
  state.canProceed = false;
}

function updateHud(mult){
  el.qIndex.textContent = String(state.questionPos + 1);
  el.qTotal.textContent = String(state.questions.length);
  el.multiplier.textContent = `${mult.toFixed(2)}×`;
}

function renderQuestion(){
  resetAnswerArea();

  const q = state.questions[state.questionPos];
  const mult = getMultiplierForPos(state.questionPos);
  updateHud(mult);

  el.questionText.textContent = q.question;
  el.questionHint.textContent = q.hint || '';

  const reveal = adminRevealForQuestion(q);
  if(reveal){
    el.adminReveal.textContent = reveal;
    el.adminReveal.classList.remove('hidden');
  }

  if(q.type === 'mc'){
    const options = shuffle(q.options.map((text, idx) => ({ text, idx })));
    for(const opt of options){
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option';
      btn.textContent = opt.text;
      btn.dataset.idx = String(opt.idx);
      btn.addEventListener('click', () => submitMCAnswer(opt.idx));
      el.answers.appendChild(btn);
    }
  } else {
    const row = document.createElement('div');
    row.className = 'answerRow';

    const input = document.createElement('input');
    input.className = 'input';
    input.type = 'text';
    input.placeholder = q.unit === '‰' ? 'pl. 35' : 'pl. 71 vagy 0.04';
    input.autocomplete = 'off';
    input.inputMode = 'decimal';

    const unitPill = document.createElement('span');
    unitPill.className = 'pill';
    unitPill.textContent = `Mértékegység: ${q.unit || '%'}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--primary';
    btn.textContent = 'Válasz beküldése';

    btn.addEventListener('click', () => submitInputAnswer(input.value));
    input.addEventListener('keydown', (e) => {
      if(e.key === 'Enter') submitInputAnswer(input.value);
    });

    row.appendChild(input);
    row.appendChild(btn);
    row.appendChild(unitPill);

    el.answers.appendChild(row);
    setTimeout(() => input.focus(), 0);
  }
}

function disableAnswerButtons(){
  const buttons = el.answers.querySelectorAll('button');
  buttons.forEach(b => {
    b.setAttribute('aria-disabled', 'true');
    b.disabled = true;
  });
  const inputs = el.answers.querySelectorAll('input');
  inputs.forEach(i => i.disabled = true);
}

async function applyCorrectAnswer(mult){
  const prev = state.currentAmount;
  const next = Math.round(state.currentAmount * mult);
  state.currentAmount = next;

  await animateNumber(el.money, prev, next);

  el.feedback.className = 'feedback feedback--good';
  el.feedback.textContent = `Helyes! Új összeg: ${formatFt(next)} Ft (szorzó: ${mult.toFixed(2)}×).`;

  el.afterAnswer.classList.remove('hidden');
  state.canProceed = true;
}

function applyWrongAnswer(correctText){
  // a játék itt véget ér; mentsük el a most használt kérdéseket, hogy a következő körben
  // nagy eséllyel ne ugyanazokat dobja.
  if(state?.usedIds) setLastUsed(state.usedIds);

  el.feedback.className = 'feedback feedback--bad';
  el.feedback.textContent = `Rossz válasz. A helyes válasz: ${correctText}. A játék véget ért.`;
  el.afterAnswer.classList.remove('hidden');

  // ilyenkor nincs továbblépés; csak új játék (a kifizetés 0)
  el.btnNext.disabled = true;
  el.btnCashOut.textContent = 'Új játék';
  el.btnCashOut.classList.remove('btn--success');
  el.btnCashOut.classList.add('btn--primary');

  state.canProceed = false;
}

function markMcChoices(chosenIndex, correctIndex){
  const buttons = el.answers.querySelectorAll('button.option');
  buttons.forEach((btn) => {
    const idx = Number(btn.dataset.idx);
    if(idx === correctIndex) btn.classList.add('option--correct');
    if(idx === chosenIndex && chosenIndex !== correctIndex) btn.classList.add('option--wrong');
  });
}

async function submitMCAnswer(chosenIndex){
  const q = state.questions[state.questionPos];
  if(q.type !== 'mc') return;

  // előbb jelöljük be a helyes/helytelen opciókat, aztán tiltunk
  markMcChoices(chosenIndex, q.answerIndex);
  disableAnswerButtons();

  const mult = getMultiplierForPos(state.questionPos);

  if(chosenIndex === q.answerIndex){
    el.btnNext.disabled = false;
    configureCashOutButtonForCashOut();
    await applyCorrectAnswer(mult);
  }else{
    const correct = q.options[q.answerIndex];
    applyWrongAnswer(correct);
  }
}

async function submitInputAnswer(raw){
  const q = state.questions[state.questionPos];
  if(q.type !== 'input') return;

  disableAnswerButtons();

  const mult = getMultiplierForPos(state.questionPos);
  const v = parsePercent(raw);
  if(v === null){
    // engedjük újra próbálni ezen a kérdésen
    openDialog('Érvénytelen válasz', 'Írj be egy számot (pl. 71, 0.04 vagy 35).');
    // visszaengedés (nem büntetünk)
    renderQuestion();
    return;
  }

  const tol = (typeof q.tolerance === 'number') ? q.tolerance : 1;
  const ok = Math.abs(v - q.answer) <= tol;

  if(ok){
    el.btnNext.disabled = false;
    configureCashOutButtonForCashOut();
    await applyCorrectAnswer(mult);
  }else{
    const correct = `${q.answer}${q.unit || '%'}`;
    applyWrongAnswer(correct);
  }
}

function configureCashOutButtonForCashOut(){
  el.btnCashOut.textContent = 'Kiszállok (kifizetés)';
  el.btnCashOut.classList.remove('btn--primary');
  el.btnCashOut.classList.add('btn--success');
}

function configureCashOutButtonForRestart(){
  el.btnCashOut.textContent = 'Új játék';
  el.btnCashOut.classList.remove('btn--success');
  el.btnCashOut.classList.add('btn--primary');
}

function startNewGame(){
  const v = validateStartingAmount();
  if(!v.ok){
    openDialog('Hibás kezdő összeg', v.msg);
    return;
  }

  const { questions, used } = buildGameQuestions();

  state = {
    startingAmount: v.value,
    currentAmount: v.value,
    questionPos: 0,
    questions,
    canProceed: false,
    usedIds: used
  };

  // UI init
  el.money.textContent = formatFt(state.currentAmount);
  el.btnNext.disabled = false;
  configureCashOutButtonForCashOut();
  el.afterAnswer.classList.add('hidden');

  showGame();
  renderQuestion();
}

function nextQuestion(){
  if(!state) return;

  if(el.btnNext.disabled) return;

  // ha rossz válasz volt, el.btnNext disabled, tehát ide nem jön
  state.questionPos += 1;

  if(state.questionPos >= state.questions.length){
    // vége a kérdéslistának: automatikus kifizetés
    setLastUsed(state.usedIds);
    openDialog('Vége a kérdéseknek', `Gratulálok! Elfogytak a kérdések ebben a körben. Kifizetés: ${formatFt(state.currentAmount)} Ft.`);
    showSetup();
    return;
  }

  el.btnNext.disabled = false;
  configureCashOutButtonForCashOut();
  renderQuestion();
}

function cashOutOrRestart(){
  if(!state){
    showSetup();
    return;
  }

  // Ha a gomb épp "Új játék" (rossz válasz után), akkor restart
  if(el.btnCashOut.textContent.trim().toLowerCase().startsWith('új')){
    configureCashOutButtonForCashOut();
    el.btnNext.disabled = false;
    showSetup();
    return;
  }

  setLastUsed(state.usedIds);
  openDialog('Kifizetés', `Sikeresen kiszálltál. Kifizetés: ${formatFt(state.currentAmount)} Ft.`);
  showSetup();
}

function giveUp(){
  if(!state) return;
  setLastUsed(state.usedIds);
  openDialog('Feladtad', `A kör véget ért. Kifizetés: 0 Ft.`);
  showSetup();
}

function wireSetupBindings(){
  // session admin state
  try{ adminUnlocked = sessionStorage.getItem(SS_ADMIN) === '1'; }catch{ adminUnlocked = false; }
  // amount <-> range sync
  const syncFromNumber = () => {
    const v = clamp(Number(el.amount.value || 0), 100, 10000);
    el.amount.value = String(v);
    el.amountRange.value = String(v);
  };
  const syncFromRange = () => {
    const v = clamp(Number(el.amountRange.value || 0), 100, 10000);
    el.amountRange.value = String(v);
    el.amount.value = String(v);
  };

  el.amount.addEventListener('input', syncFromNumber);
  el.amountRange.addEventListener('input', syncFromRange);

  el.btnStart.addEventListener('click', startNewGame);
  el.btnHow.addEventListener('click', () => {
    openDialog(
      'Hogyan működik?',
      '1) Válassz kezdő összeget (100–10 000 Ft).\n' +
      '2) Az első 5 kérdés feleletválasztós, kis szorzókkal (1.10× → 1.50×).\n' +
      '3) Utána beírós kérdések jönnek nagyobb szorzókkal.\n' +
      '4) Minden helyes válasz után választhatsz: következő kérdés vagy kiszállás (kifizetés).\n' +
      '5) Hibás válasz esetén a kör véget ér.'
    );
  });

  el.btnNewGame.addEventListener('click', () => {
    // csak UI reset – nem írja felül a localStorage-t
    state = null;
    configureCashOutButtonForCashOut();
    el.btnNext.disabled = false;
    showSetup();
  });

  el.btnAdmin.addEventListener('click', () => {
    if(adminUnlocked){
      openDialog('Admin mód', 'Már be vagy lépve ebben a munkamenetben.');
      return;
    }
    openAdminDialog();
  });

  el.adminCancel.addEventListener('click', closeAdminDialog);
  el.adminSubmit.addEventListener('click', () => {
    const pw = String(el.adminPassword.value || '').trim();
    if(pw === 'admin'){
      closeAdminDialog();
      enableAdmin();
    }else{
      openDialog('Hiba', 'Hibás jelszó.');
    }
  });

  el.adminPassword.addEventListener('keydown', (e) => {
    if(e.key === 'Enter') el.adminSubmit.click();
    if(e.key === 'Escape') closeAdminDialog();
  });

  el.adminDialog.addEventListener('click', (e) => {
    if(e.target === el.adminDialog) closeAdminDialog();
  });

  el.btnNext.addEventListener('click', nextQuestion);
  el.btnCashOut.addEventListener('click', cashOutOrRestart);
  el.btnGiveUp.addEventListener('click', giveUp);

  el.dialogClose.addEventListener('click', closeDialog);
  el.dialog.addEventListener('click', (e) => {
    // kattintás a háttérre: zár
    if(e.target === el.dialog) closeDialog();
  });
}

wireSetupBindings();
showSetup();
