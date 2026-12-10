(() => {
  'use strict';
  const D = window.STUDY_DATA;
  if (!D) { document.getElementById('main').textContent = '题库未能加载，请刷新页面。'; return; }
  const CATEGORIES = {
    vocabulary: {name:'词汇选择', english:'Vocabulary', part:'PART I', icon:'Aa', description:'在具体语境中辨析词义与搭配'},
    cloze: {name:'完形填空', english:'Cloze Test', part:'PART II', icon:'[ · ]', description:'练习报告动词、衔接词与选词填空'},
    ordering: {name:'句子排序', english:'Ordering', part:'PART III', icon:'⇄', description:'把握逻辑线索，组织连贯篇章'},
    reading: {name:'阅读理解', english:'Reading Comprehension', part:'PART IV', icon:'≡', description:'理解学术语篇、句子功能与作者观点'}
  };
  const INDEX = new Map(D.questions.map(q => [q.id,q]));
  const VINDEX = new Map(D.vocabulary.map(w => [w.word.toLowerCase(),w]));
  const STORE_KEY = 'ucas-english-practice-v1';
  const $ = (s, scope=document) => scope.querySelector(s);
  const $$ = (s, scope=document) => [...scope.querySelectorAll(s)];
  const esc = text => String(text ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\x22/g,'&quot;').replace(/\x27/g,'&#39;');
  const textHTML = text => esc(text).replace(/_{2,}/g, '<span class="blank">______</span>');
  const DEFAULT = () => ({version:1,records:{},favorites:[],knownWords:[],session:null});
  let state=DEFAULT(), storageAvailable=true, toastTimer;
  function validState(value) {
    if (!value || value.version!==1 || !value.records || typeof value.records!=='object' || Array.isArray(value.records) || !Array.isArray(value.favorites) || !Array.isArray(value.knownWords)) throw new Error('备份格式不正确');
    const clean=DEFAULT();
    for(const [id,r] of Object.entries(value.records)) {
      if(!INDEX.has(id) || !r || !Number.isFinite(r.attempts) || r.attempts<0) continue;
      clean.records[id]={attempts:Math.floor(r.attempts),correctCount:Math.min(Math.floor(r.attempts),Math.max(0,Number(r.correctCount)||0)),lastCorrect:r.lastCorrect===true,lastAnswer:Array.isArray(r.lastAnswer)?r.lastAnswer.map(String):[],updatedAt:Number(r.updatedAt)||0};
    }
    clean.favorites=[...new Set(value.favorites.filter(id=>INDEX.has(id)))];
    clean.knownWords=[...new Set(value.knownWords.filter(id=>D.vocabulary.some(w=>w.id===id)))];
    const s=value.session;
    if(s && Array.isArray(s.queue) && s.queue.length && s.queue.every(id=>INDEX.has(id))) {
      const queue=[...new Set(s.queue)];
      clean.session={queue,index:Math.max(0,Math.min(queue.length-1,Math.floor(Number(s.index)||0))),results:{},drafts:{},revealed:{},title:String(s.title||'综合练习'),done:s.done===true,mode:String(s.mode||'sequence')};
      for(const id of queue){
        const q=INDEX.get(id),allowed=q.options.map(o=>o.key);
        const a=s.drafts?.[id];
        if(Array.isArray(a))clean.session.drafts[id]=a.slice(0,q.answers.length).map(v=>allowed.includes(v)?v:'');
        const result=s.results?.[id];
        if(result&&Array.isArray(result.answer)&&result.answer.length===q.answers.length&&result.answer.every(v=>allowed.includes(v))){
          clean.session.results[id]={answer:[...result.answer],correct:result.answer.every((v,i)=>v===q.answers[i])};
          clean.session.drafts[id]=[...result.answer];
        }
        if(s.revealed?.[id]===true)clean.session.revealed[id]=true;
      }
    }
    return clean;
  }
  try { const saved=localStorage.getItem(STORE_KEY); if(saved) state=validState(JSON.parse(saved)); } catch(e) { storageAvailable=false; }
  function save() {
    try {localStorage.setItem(STORE_KEY,JSON.stringify(state));} catch(e) {if(storageAvailable) toast('浏览器无法保存记录，请到“数据备份与设置”导出进度。');storageAvailable=false;}
    updateCounts();
  }
  function toast(message) {$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3000);}
  function updateCounts(){ $('#wrong-count').textContent=wrongQuestions().length;$('#favorite-count').textContent=state.favorites.length; }
  function wrongQuestions(){return D.questions.filter(q=>state.records[q.id]?.lastCorrect===false);}
  function stats(){
    const records=Object.values(state.records);
    const attempts=records.reduce((n,r)=>n+r.attempts,0);
    const correct=records.reduce((n,r)=>n+r.correctCount,0);
    return {studied:records.length,attempts,correct,accuracy:attempts?Math.round(correct/attempts*100):null};
  }
  function shuffled(items){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  function route(hash){ if(location.hash===hash) render();else location.hash=hash; }
  function heading(eyebrow,title,description,aside=''){return `<div class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${aside}</div>`;}
  function sourceTag(q){return q.source.type==='sample'?'<span class="tag sample">机考样题</span>':'<span class="tag neutral">Excel 原题</span>';}
  function statusTag(q){const r=state.records[q.id];return r?`<span class="tag ${r.lastCorrect?'correct':'wrong'}">${r.lastCorrect?'已答对':'待复习'}</span>`:'';}
  function startSession(questions,title,mode='sequence'){
    if(!questions.length){toast('当前筛选下没有题目。');return;}
    const items=mode==='random'?shuffled(questions):questions;
    state.session={queue:items.map(q=>q.id),index:0,results:{},drafts:{},revealed:{},title,mode,done:false};save();route('#practice');
  }
  function startCategory(category){startSession(D.questions.filter(q=>q.category===category),CATEGORIES[category].name);}
  let bankPage=1, bankQuery='', bankCategory='',bankSource='',bankStatus='';
  let vocabPage=1,vocabQuery='',vocabGroup='',vocabStatus='',vocabHide=false,vocabShown=new Set();
  let view='home';
  function home(){
    const s=stats(); const progress=Math.round(s.studied/D.questions.length*100);
    const date=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
    const resume=state.session&&!state.session.done;
    return `${heading('A LITTLE PRACTICE, EVERY DAY','把每一次练习，变成积累。','按机考题型逐项练习，在原题中熟悉学术英语。',`<div class="date-label">${esc(date)}</div>`)}
      <section class="hero" aria-label="开始练习"><div class="hero-content"><div class="eyebrow">YOUR NEXT SMALL STEP</div><h2>${resume?'继续上一次练习。':'从一小组题目开始。'}</h2><p>${resume?`上次练习：${esc(state.session.title)} · 进度 ${state.session.index+1} / ${state.session.queue.length}`:'随机抽取 10 条原题，给今天留一点专注的时间。'}</p><div class="hero-actions"><button class="button cream" data-action="${resume?'resume':'quick'}">${resume?'继续练习':'随机练习 10 题'} <span aria-hidden="true">↗</span></button><button class="button ghost" data-action="sample">练一遍样题</button></div></div><div class="hero-note"><div class="big">${progress}<small>%</small></div><div class="caption">原题已练 ${s.studied} / ${D.questions.length}</div></div></section>
      <section class="stats" aria-label="学习统计"><div class="stat"><div class="stat-label">已练习题目</div><div class="stat-value">${s.studied}<small>/ 452</small></div></div><div class="stat"><div class="stat-label">累计答题正确率</div><div class="stat-value">${s.accuracy===null?'—':s.accuracy}<small>${s.accuracy===null?'尚未作答':'%'}</small></div></div><div class="stat"><div class="stat-label">待复习错题</div><div class="stat-value">${wrongQuestions().length}<small>条</small></div></div><div class="stat"><div class="stat-label">已掌握学术词汇</div><div class="stat-value">${state.knownWords.length}<small>/ 570</small></div></div></section>
      <div class="section-heading"><h2>按题型练习 <small>沿用样题的四个部分</small></h2><a class="text-button" href="#bank">查看全部题目 ↗</a></div>
      <section class="category-grid" aria-label="四类题型">${Object.entries(CATEGORIES).map(([key,c])=>{const list=D.questions.filter(q=>q.category===key);const done=list.filter(q=>state.records[q.id]).length;return `<article class="category-card"><div class="category-top"><span class="category-icon" aria-hidden="true">${c.icon}</span><span class="part-number">${c.part}</span></div><h3>${c.name}</h3><span class="english">${c.english}</span><p class="category-description">${c.description}</p><div class="category-bottom"><span class="count"><b>${list.length}</b> 条 · 已练 ${done}</span><button class="start-link" data-start-category="${key}" aria-label="开始${c.name}练习">开始练习 ↗</button></div></article>`}).join('')}</section>
      <div class="subgrid"><section class="note-panel"><div class="note-icon" aria-hidden="true">Aa</div><div><h3>让词汇回到语境里</h3><p>570 个学术词汇，保留中文释义和中英搭配。<br>练习中双击英文单词，可在词表内快速查阅。</p><a href="#vocabulary">打开学术词汇表 ↗</a></div></section><section class="note-panel"><div class="note-icon" aria-hidden="true">↗</div><div><h3>每一道题，都有出处</h3><p>431 条 Excel 原题 + 21 组样题，共 452 条。<br>排序按组计数；缺失原文会单独提示。</p><a href="#sources">查看原始材料与教材入口 ↗</a></div></section></div>
      <div style="text-align:right;margin-top:18px"><a class="text-button" href="#settings">导出学习记录与数据设置 ↗</a></div>`;
  }
  function filteredBank(){
    let list=view==='wrong'?wrongQuestions():view==='favorites'?D.questions.filter(q=>state.favorites.includes(q.id)):D.questions;
    const query=bankQuery.toLowerCase().trim();
    return list.filter(q=>(!bankCategory||q.category===bankCategory)&&(!bankSource||q.source.type===bankSource)&&(!bankStatus||(bankStatus==='new'?!state.records[q.id]:bankStatus==='done'?!!state.records[q.id]:state.records[q.id]?.lastCorrect===false))&&(!query||[q.id,q.prompt,q.quiz,...q.options.map(o=>o.text)].join(' ').toLowerCase().includes(query)));
  }
  function bank(){
    const title=view==='wrong'?'把不确定，练成确定。':view==='favorites'?'值得再看一遍的题目。':'所有原题，一目了然。';
    const description=view==='wrong'?'最近一次答错的题目会留在这里，再次答对后自动移出。':view==='favorites'?'练习时点击星标，把重点题目留给下一次复习。':'保留原编号与原文。可按题型、来源或做题状态筛选。';
    return `${heading(view==='wrong'?'REVISIT & REMEMBER':view==='favorites'?'YOUR COLLECTION':'THE QUESTION BANK',title,description)}<div class="toolbar"><label class="search-field"><input class="input" id="bank-search" type="search" placeholder="搜索题干、单词或题号，例如 Q012" aria-label="搜索题目" value="${esc(bankQuery)}"></label><select id="bank-category" aria-label="筛选题型"><option value="">全部题型</option>${Object.entries(CATEGORIES).map(([id,c])=>`<option value="${id}" ${id===bankCategory?'selected':''}>${c.name}</option>`).join('')}</select><select id="bank-source" aria-label="筛选来源"><option value="">全部来源</option><option value="xlsx" ${bankSource==='xlsx'?'selected':''}>Excel 原题</option><option value="sample" ${bankSource==='sample'?'selected':''}>机考样题</option></select><select id="bank-status" aria-label="筛选答题状态"><option value="">全部状态</option><option value="new" ${bankStatus==='new'?'selected':''}>尚未作答</option><option value="done" ${bankStatus==='done'?'selected':''}>已经练习</option><option value="wrong" ${bankStatus==='wrong'?'selected':''}>待复习</option></select></div><div id="bank-results"></div>`;
  }
  function bankResults(){
    const list=filteredBank();const pages=Math.max(1,Math.ceil(list.length/20));bankPage=Math.min(bankPage,pages);
    const visible=list.slice((bankPage-1)*20,bankPage*20);
    $('#bank-results').innerHTML=`<div class="section-heading bank-heading"><span class="muted">找到 ${list.length} 条题目</span><div><button class="text-button" data-action="bank-sequence">顺序练习</button><span class="muted"> &nbsp; / &nbsp; </span><button class="text-button" data-action="bank-random">随机练习 ↗</button></div></div>${list.length?`<div class="question-list">${visible.map(q=>`<button class="question-row" data-question="${q.id}"><span class="row-id">${q.id}</span><span class="row-body"><span class="tags"><span class="tag">${CATEGORIES[q.category].name}</span>${sourceTag(q)}<span class="tag neutral">${esc(q.quiz)}</span>${statusTag(q)}${q.missingMaterial?'<span class="tag warning">原文待补</span>':''}</span><p>${esc(q.prompt.replace(/\n/g,' '))}</p></span><span class="row-arrow" aria-hidden="true">↗</span></button>`).join('')}</div><div class="pagination"><span>第 ${bankPage} / ${pages} 页 · 每页 20 条</span><div><button class="button small" data-bank-page="${bankPage-1}" ${bankPage===1?'disabled':''}>上一页</button><button class="button small" data-bank-page="${bankPage+1}" ${bankPage===pages?'disabled':''}>下一页</button></div></div>`:`<div class="empty"><div class="empty-icon">${view==='wrong'?'↺':view==='favorites'?'☆':'⌕'}</div><h2>${view==='wrong'?'暂时没有待复习错题':view==='favorites'?'还没有收藏题目':'没有匹配的题目'}</h2><p>可以调整筛选条件，或回到总览开始一组练习。</p><a href="#home" class="button small">回到学习总览</a></div>`}`;
  }
  function sourceDescription(q){return q.source.type==='xlsx'?`${q.source.file} · ${q.source.sheet}!第 ${q.source.row} 行 · ${q.id}`:`${q.source.file} · 第 ${q.source.page} 页 · 原题 ${q.source.number}`;}
  function readingMarkup(q){
    const materials=D.readings[q.materialId]||[];const present=materials.filter(m=>!m.missing);const external=D.externalReadings[q.onlineReading]||(q.missingMaterial?D.externalReadings.BOOK:null);
    let html='';
    if(present.length){html+=`<details class="reading-section" open><summary>阅读材料 · ${esc(q.materialId)} <span aria-hidden="true">⌄</span></summary><div class="reading-content">${present.map(m=>{let t=esc(m.text);if(q.materialId==='SAMPLE-BIRDS'){t=t.replace(esc('Reasons for greater use of disturbed habitats by birds during certain periods remain speculative, but abundant food and protection from predators have been proposed (Marshall et al. 2003).'),v=>`<u>${v}</u>`).replace('avian','<u>avian</u>');if(t.startsWith('Para. 4'))t=t.replace(/We predicted[\s\S]*$/,v=>`<u>${v}</u>`);}return `<h4>${esc(m.title)}</h4><p>${t}</p>`}).join('')}</div></details>`;}
    if(q.missingMaterial){html+=`<div class="source-warning">原文件未附完整阅读原文${materials.length?`，教材定位：${esc(materials.map(m=>m.title).join('；'))}`:''}。${external?`<br><a href="${esc(external.url)}" target="_blank" rel="noopener noreferrer">${esc(external.title)} ↗</a><br>${esc(external.note)}`:' 可先练习原题与选项；原文入口见“材料与教材入口”。'}</div>`;}
    return html;
  }
  function draft(q){const stored=state.session.drafts[q.id];return Array.isArray(stored)?stored:[];}
  function practice(){
    const s=state.session;if(!s)return `<div class="empty"><h2>选择一类题目，开始练习。</h2><a href="#home" class="button primary">回到学习总览</a></div>`;
    if(s.done)return results();
    const q=INDEX.get(s.queue[s.index]);const c=CATEGORIES[q.category];const saved=draft(q);
    const result=s.results[q.id];const revealed=!!s.revealed[q.id]||!!result;
    const submitted=Object.keys(s.results).length;
    return `<div class="practice-top"><button class="back-button" data-action="leave">← 学习总览</button><span class="session-meta">${esc(s.title)} &nbsp; · &nbsp; ${s.index+1} / ${s.queue.length}</span></div><div class="progress-track"><div class="progress-fill" style="width:${submitted/s.queue.length*100}%"></div></div><div class="practice-layout"><article class="question-card"><div class="question-card-top"><div><div class="eyebrow">${c.part} / ${c.english.toUpperCase()}</div><div class="tags"><h2>${c.name}</h2><span class="tag neutral">${q.id}</span>${sourceTag(q)}</div></div><button class="icon-button ${state.favorites.includes(q.id)?'saved':''}" data-favorite="${q.id}" aria-label="${state.favorites.includes(q.id)?'取消收藏':'收藏题目'}" aria-pressed="${state.favorites.includes(q.id)}">${state.favorites.includes(q.id)?'★':'☆'}</button></div>${readingMarkup(q)}${q.notes.length?`<div class="source-warning">${q.notes.map(esc).join('<br>')}</div>`:''}<div class="english-text question-prompt" lang="en">${textHTML(q.prompt)}</div>${q.kind==='order'?orderInputs(q,saved,revealed):q.kind==='match'?matchInputs(q,saved,revealed):singleInputs(q,saved,revealed)}${revealed?feedback(q,result):''}<div class="practice-actions"><button class="button small" data-action="previous" ${s.index===0?'disabled':''}>← 上一题</button>${!revealed?'<button class="button primary" id="submit-answer" data-action="submit">提交答案</button><button class="text-button" data-action="reveal">查看答案</button>':''}<span class="spacer"></span><button class="button ${revealed?'primary':''} next-button" data-action="next">${s.index===s.queue.length-1?'查看本组结果':'下一题 →'}</button></div><details class="source-details"><summary>原题出处与答案依据</summary><p>${esc(sourceDescription(q))}<br>原分类：${esc(q.originalType)}<br>原始材料保留在本地，未随网页公开上传。</p><p>${esc(q.source.evidence)}</p>${q.sourceText&&revealed?`<p>样题中的原句：${esc(q.sourceText)}</p>`:''}</details></article><aside class="session-panel" aria-label="练习导航"><h3>本组进度 <span class="muted">${submitted} / ${s.queue.length}</span></h3><div class="session-grid">${s.queue.map((id,i)=>`<button data-session-index="${i}" class="${i===s.index?'current ':''}${s.results[id]?(s.results[id].correct?'answered-right':'answered-wrong'):s.revealed[id]?'revealed':''}" aria-label="第 ${i+1} 题 ${id}${s.results[id]?(s.results[id].correct?' 已答对':' 已答错'):s.revealed[id]?' 已查看答案':''}" ${i===s.index?'aria-current="step"':''}>${i+1}</button>`).join('')}</div><div class="session-legend"><span><i></i>答对</span><span><i class="red"></i>答错</span><span>描边：当前</span></div><hr class="mini-divider"><div class="lookup-block"><h3>查一个学术词汇</h3><form id="lookup-form" class="word-lookup"><input id="lookup-input" class="input" placeholder="例如 analysis" aria-label="要查询的学术词汇" autocomplete="off"><button class="icon-button" type="submit" aria-label="查词">↗</button></form></div><p>也可双击题干中的英文单词。<br>单选题按 A–${q.options.at(-1).key} 选择，Enter 提交。<br>排序题按选项点击顺序作答。<br>本组采用整条题目判对，不换算机考分数。</p></aside></div>`;
  }
  function singleInputs(q,saved,revealed){return `<fieldset style="border:0;padding:0;margin:0"><legend class="muted" style="margin-bottom:12px">选择一个最合适的答案</legend><div class="option-list">${q.options.map(o=>`<label class="option ${revealed?(q.answers.includes(o.key)?'correct-option':saved.includes(o.key)?'wrong-option':'')+' disabled':''}"><input type="radio" name="answer" value="${o.key}" ${saved[0]===o.key?'checked':''} ${revealed?'disabled':''}><span class="option-letter">${o.key}</span><span class="option-text" lang="en">${esc(o.text)}</span></label>`).join('')}</div></fieldset>`;}
  function matchInputs(q,saved,revealed){return `<div class="option-list">${q.options.map(o=>`<div class="option disabled"><span class="option-letter">${o.key}</span><span class="option-text" lang="en">${esc(o.text)}</span></div>`).join('')}</div><div class="match-inputs">${q.answers.map((a,i)=>`<label class="match-row ${revealed?(saved[i]===a?'right':'wrong'):''}"><span>位置 ${i+1}</span><select data-slot="${i}" aria-label="第 ${i+1} 个答案" ${revealed?'disabled':''}><option value="">请选择</option>${q.options.map(o=>`<option value="${o.key}" ${saved[i]===o.key?'selected':''}>${o.key}. ${esc(o.text)}</option>`).join('')}</select>${revealed?`<span>答案 ${a}</span>`:''}</label>`).join('')}</div>`;}
  function orderInputs(q,saved,revealed){return `<div class="order-slots" aria-label="已选句子顺序">${q.answers.map((a,i)=>`${i?'<span class="arrow" aria-hidden="true">→</span>':''}<button class="order-slot ${saved[i]?'filled':''}" data-remove-slot="${i}" aria-label="第 ${i+1} 位${saved[i]?`为 ${saved[i]}，点击移除`:''}" ${revealed||!saved[i]?'disabled':''}>${saved[i]||'·'}</button>`).join('')}</div><div class="order-help">按顺序点击下方句子；点击上方字母可移除并重新排列。</div><div class="option-list">${q.options.map(o=>`<button class="option order-option" data-order-choice="${o.key}" ${revealed||saved.includes(o.key)?'disabled':''}><span class="option-letter">${o.key}</span><span class="option-text" lang="en">${esc(o.text)}</span>${saved.includes(o.key)?`<span class="order-position">第 ${saved.indexOf(o.key)+1} 位</span>`:''}</button>`).join('')}</div>`;}
  function feedback(q,result){
    const correct=result?.correct;const partial=result?result.answer.filter((a,i)=>a===q.answers[i]).length:0;
    return `<div class="answer-feedback ${result?(correct?'':'incorrect'):'reveal'}" role="status"><h3>${result?(correct?'✓ 回答正确':'再巩固一次'):'已显示答案 · 本次不计入做题记录'}${result&&q.kind!=='single'?` · ${partial} / ${q.answers.length} 个位置正确`:''}</h3><p><strong>原文件答案：${esc(q.answerRaw)}</strong></p><p>${esc(q.answerText)}</p>${q.explanation?`<p><strong>样题原解析</strong><br>${esc(q.explanation)}</p>`:'<p class="feedback-caption">答案按原文件保留；原材料未提供逐题解析。</p>'}</div>${chineseMeaning(q)}`;
  }
  function chineseMeaning(q){
    if(!q.zh)return '';
    const passages=(D.readings[q.materialId]||[]).filter(part=>part.zh);
    return `<section class="translation-panel" aria-label="中文释义" lang="zh-CN"><div class="translation-heading"><h3>中文释义</h3><span>答后参考</span></div><p class="translation-note">辅助翻译，供理解原题；原文中的识别缺字可能影响译文。</p><h4>题干释义</h4><div class="translation-prompt">${textHTML(q.zh.prompt)}</div><h4>选项释义</h4><dl class="translation-options">${q.zh.options.map(o=>`<div class="translation-choice ${q.kind==='single'&&q.answers.includes(o.key)?'translation-correct':''}" data-zh-choice="${esc(o.key)}"><dt>${esc(o.key)}</dt><dd>${esc(o.text)}${q.kind==='single'&&q.answers.includes(o.key)?'<span class="translation-answer-tag">正确选项</span>':''}</dd></div>`).join('')}</dl>${passages.length?`<details class="translation-reading"><summary>阅读材料中文参考 · ${esc(q.materialId)}</summary>${passages.map(p=>`<h4>${esc(p.title)}</h4><p>${esc(p.zh)}</p>`).join('')}</details>`:''}</section>`;
  }
  function submit(){
    const s=state.session;if(!s||s.done)return;const q=INDEX.get(s.queue[s.index]);if(s.results[q.id]||s.revealed[q.id])return;
    const answer=draft(q);if(answer.length!==q.answers.length||answer.some(a=>!a)||answer.filter(Boolean).length!==q.answers.length){toast(q.kind==='single'?'先选择一个答案。':'请填好所有答题位置。');return;}
    const correct=answer.every((a,i)=>a===q.answers[i]);
    s.results[q.id]={answer:[...answer],correct};
    const previous=state.records[q.id]||{attempts:0,correctCount:0};
    state.records[q.id]={attempts:previous.attempts+1,correctCount:previous.correctCount+(correct?1:0),lastCorrect:correct,lastAnswer:[...answer],updatedAt:Date.now()};save();renderPractice(false);
    $('.answer-feedback')?.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  function results(){
    const s=state.session;const results=Object.values(s.results);const correct=results.filter(r=>r.correct).length;const rate=results.length?Math.round(correct/results.length*100):null;
    return `<div class="panel results"><div class="eyebrow">ONE STEP FURTHER</div><div class="result-ring"><strong>${rate===null?'—':rate+'%'}</strong><span>本组已提交题目正确率</span></div><h1>这一组，练习完成。</h1><p>${esc(s.title)} · 按整条题目判对，排序和连线按组计数。</p><div class="result-details"><div><strong>${results.length}</strong><span>已提交 / 共 ${s.queue.length}</span></div><div><strong>${correct}</strong><span>回答正确</span></div><div><strong>${s.queue.length-results.length}</strong><span>未提交（含查看答案）</span></div></div><div class="settings-actions"><button class="button primary" data-action="repeat-wrong" ${results.some(r=>!r.correct)?'':'disabled'}>再练本组错题</button><button class="button" data-action="review-session">逐题查看答案与释义</button><button class="button" data-action="repeat-session">重新练习本组</button><a href="#home" class="button">回到总览</a></div></div>`;
  }
  function filteredVocab(){return D.vocabulary.filter(w=>(!vocabGroup||w.group===Number(vocabGroup))&&(!vocabStatus||(vocabStatus==='known'?state.knownWords.includes(w.id):!state.knownWords.includes(w.id)))&&(!vocabQuery||[w.word,w.definition,w.collocation].join(' ').toLowerCase().includes(vocabQuery.toLowerCase().trim())));}
  function vocabulary(){return `${heading('ACADEMIC WORD LIST','给学术表达，多一点储备。','570 个词条，沿用 PDF 的十组词频顺序；仅作词汇复习，不生成新题。')}<div class="vocab-toolbar"><div class="toolbar"><label class="search-field"><input class="input" id="vocab-search" type="search" aria-label="搜索学术词汇" placeholder="搜索英文、中文或搭配" value="${esc(vocabQuery)}"></label><select id="vocab-group" aria-label="筛选词汇组"><option value="">全部分组</option>${Array.from({length:10},(_,i)=>`<option value="${i+1}" ${String(i+1)===vocabGroup?'selected':''}>第 ${i+1} 组</option>`).join('')}</select><select id="vocab-status" aria-label="筛选词汇掌握状态"><option value="">全部词汇</option><option value="new" ${vocabStatus==='new'?'selected':''}>尚未掌握</option><option value="known" ${vocabStatus==='known'?'selected':''}>已经掌握</option></select><label class="filter-label"><input type="checkbox" id="vocab-hide" ${vocabHide?'checked':''}>遮住释义</label></div></div><div id="vocab-results"></div>`;}
  function vocabCard(w,modal=false){const known=state.knownWords.includes(w.id);const hide=!modal&&vocabHide&&!vocabShown.has(w.id);return `<article class="vocab-card ${known?'known':''}"><div class="vocab-card-header"><span class="vocab-word" lang="en">${esc(w.word)}</span><span class="tag neutral">第 ${w.group} 组</span></div>${hide?`<button class="vocab-toggle" style="margin:24px 0" data-show-word="${w.id}">点击回忆并显示释义 ↓</button>`:`<div class="vocab-definition">${esc(w.definition)}</div><div class="vocab-collocation">${esc(w.collocation)}</div>${w.note?`<div class="vocab-note">${esc(w.note)}</div>`:''}`}<div class="vocab-bottom"><span>词汇表 PDF · 第 ${w.page} 页</span><button class="vocab-toggle" data-known-word="${w.id}" aria-pressed="${known}">${known?'✓ 已掌握':'○ 标记掌握'}</button></div>${modal?`<div style="margin-top:16px"><button class="button small" data-related-word="${esc(w.word)}">查找包含此词的原题 ↗</button></div>`:''}</article>`;}
  function vocabResults(){const list=filteredVocab();const pages=Math.max(1,Math.ceil(list.length/20));vocabPage=Math.min(vocabPage,pages);$('#vocab-results').innerHTML=`<div class="section-heading"><span class="muted">${list.length} 个词条 · 已掌握 ${state.knownWords.length} / 570</span><span class="muted">释义与搭配取自所提供 PDF</span></div>${list.length?`<div class="vocab-grid">${list.slice((vocabPage-1)*20,vocabPage*20).map(w=>vocabCard(w)).join('')}</div><div class="pagination"><span>第 ${vocabPage} / ${pages} 页</span><div><button class="button small" data-vocab-page="${vocabPage-1}" ${vocabPage===1?'disabled':''}>上一页</button><button class="button small" data-vocab-page="${vocabPage+1}" ${vocabPage===pages?'disabled':''}>下一页</button></div></div>`:'<div class="empty"><h2>没有找到对应词条</h2><p>可使用原形、中文或部分单词搜索。</p></div>'}`;}
  function lookup(word){
    const cleaned=word.toLowerCase().trim().replace(/^[^a-z]+|[^a-z-]+$/g,'');
    const variants=[cleaned,cleaned.replace(/s$/,''),cleaned.replace(/es$/,''),cleaned.replace(/ed$/,''),cleaned.replace(/ed$/,'e'),cleaned.replace(/ing$/,''),cleaned.replace(/ing$/,'e'),cleaned.replace(/ies$/,'y')];
    const found=variants.map(v=>VINDEX.get(v)).find(Boolean);
    const matches=found?[found]:D.vocabulary.filter(w=>cleaned&&w.word.toLowerCase().includes(cleaned)).slice(0,8);
    if(!matches.length){toast('词汇表中未找到此词，可尝试词典原形。');return;}
    $('#word-dialog-content').innerHTML=matches.map(w=>vocabCard(w,true)).join('');
    if(!$('#word-dialog').open)$('#word-dialog').showModal();
  }
  function sources(){return `${heading('TRACEABLE BY DESIGN','原题、原材料，以及阅读入口。','题干、选项和答案均来自你提供的 Excel 或机考样题。')}<div class="source-grid">${[{kind:'XLSX',title:'国科大英语慕课题库',description:'431 条原题。每条保留 Q 编号、工作表行号与原表的截图判分说明。',file:'bank.xlsx'},{kind:'PDF',title:'硕士学位英语机考测验样题',description:'2024 春样题，包含四大题型。25 个答题位置整理为 21 条练习，其中排序按组。',file:'sample.pdf'},{kind:'AWL',title:'学术词汇 570',description:'保留十组词频分组、中文释义和中英搭配；用于查词与遮义复习，不生成额外题目。',file:'vocabulary.pdf'}].map(s=>`<section class="source-card"><span class="file-kind">${s.kind}</span><h3>${s.title}</h3><p>${s.description}</p><span class="tag neutral">保留出处 · 原始文件不公开上传</span></section>`).join('')}</div><div class="panel"><div class="section-heading"><h2>教材与原作阅读</h2><span class="muted">2026-12-10 核对</span></div><p class="muted">已检索教材和对应原作。下列入口用于补充阅读上下文；原作可能与教材节选存在段落编号差异。未找到全文的材料会明确提示。</p>${['FLTRP','U1U2','BOOK','R01','R02','R05'].map(key=>{const r=D.externalReadings[key];return `<article class="reading-resource"><h3>${esc(r.title)}</h3><p>${esc(r.note)}</p><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">前往阅读入口 ↗</a></article>`}).join('')}</div><div class="panel" style="margin-top:20px"><h2 style="font-size:15px;font-weight:550">整理方式</h2><ul class="bullet-notes"><li>保留 Excel 题干、选项、答案和原有 OCR 拼写，不根据推测改答案。</li><li>Q165、Q279 依据排序题干归入“句子排序”，原始分类在题目出处中保留。</li><li>阅读单选、句子释义和语篇功能识别归入阅读理解；选词连线归入完形填空。</li><li>样题完形中已填出的下划线词恢复为空格，答案与选项保持原样；16–20 小题合并为一组排序。</li><li>缺少阅读材料或题干存在截断时保留提示，不编造缺失内容。题目按条／组统计，正确率不换算为机考成绩。</li></ul><a class="text-button" href="source-manifest.json" target="_blank" rel="noopener">查看题量与源文件校验清单 ↗</a></div>`;}
  function settings(){return `${heading('YOUR PROGRESS, YOUR COPY','把进度，留在自己手里。','所有答题记录、错题、收藏和词汇掌握状态仅存放在当前浏览器。')}<div class="settings-grid"><section class="panel"><h2>导出与恢复</h2><p>换浏览器或换设备前，先导出 JSON 备份，再在新设备导入。网页不会自动跨设备同步。</p><div class="settings-actions"><button class="button primary" data-action="export">导出学习记录</button><label class="button" for="import-file" style="cursor:pointer">导入已有备份</label><input id="import-file" type="file" accept="application/json,.json" hidden></div></section><section class="panel"><h2>重新开始</h2><p>仅清除当前浏览器中的学习记录。重置前可先导出备份。</p><button class="button danger-button" data-action="reset-confirm">重置本机学习记录</button><div id="reset-confirmation"></div></section><section class="panel"><h2>记录说明</h2><p>提交答案后计为一次作答。查看答案不计入已练题量与正确率。连线和排序按整条题目判对，并逐个位置显示结果；错题以最近一次作答为准，答对后自动移出错题本。</p></section></div>`;}
  function renderPractice(scroll=true){$('#main').innerHTML=practice();if(scroll)window.scrollTo({top:0});updateCounts();}
  function render(){
    const hash=location.hash.slice(1)||'home';
    if(hash==='main')return;
    view=['home','bank','wrong','favorites','practice','vocabulary','sources','settings'].includes(hash)?hash:'home';
    $$('[data-nav]').forEach(a=>{const active=a.dataset.nav===(view==='practice'?'bank':view);a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    let content=view==='home'?home():['bank','wrong','favorites'].includes(view)?bank():view==='practice'?practice():view==='vocabulary'?vocabulary():view==='sources'?sources():settings();
    if(!storageAvailable)content='<div class="storage-alert">当前浏览器不能持久保存记录。离开前请到“数据备份与设置”导出进度。</div>'+content;
    $('#main').innerHTML=content;
    if(['bank','wrong','favorites'].includes(view))bankResults();
    if(view==='vocabulary')vocabResults();
    updateCounts();window.scrollTo({top:0});
    document.title=(view==='practice'?state.session?.title||'练习':{home:'学习总览',bank:'全部题目',wrong:'错题复习',favorites:'我的收藏',vocabulary:'学术词汇',sources:'材料与教材',settings:'数据备份'}[view])+' · 学位英语练习室';
  }
  document.addEventListener('click',event=>{
    const b=event.target.closest('button,[data-related-word]');if(!b||b.disabled)return;
    if(b.dataset.startCategory)return startCategory(b.dataset.startCategory);
    if(b.dataset.question){startSession([INDEX.get(b.dataset.question)],'单题练习');return;}
    if(b.dataset.bankPage){bankPage=Number(b.dataset.bankPage);bankResults();window.scrollTo({top:0});return;}
    if(b.dataset.vocabPage){vocabPage=Number(b.dataset.vocabPage);vocabResults();window.scrollTo({top:0});return;}
    if(b.dataset.favorite){const id=b.dataset.favorite;const i=state.favorites.indexOf(id);if(i<0)state.favorites.push(id);else state.favorites.splice(i,1);save();b.classList.toggle('saved',i<0);b.textContent=i<0?'★':'☆';b.setAttribute('aria-pressed',String(i<0));b.setAttribute('aria-label',i<0?'取消收藏':'收藏题目');toast(i<0?'已加入收藏':'已取消收藏');return;}
    if(b.dataset.sessionIndex){state.session.index=Number(b.dataset.sessionIndex);save();renderPractice();return;}
    if(b.dataset.orderChoice){const q=INDEX.get(state.session.queue[state.session.index]);const a=draft(q);if(!a.includes(b.dataset.orderChoice)){state.session.drafts[q.id]=[...a,b.dataset.orderChoice];save();renderPractice(false);}return;}
    if(b.dataset.removeSlot){const q=INDEX.get(state.session.queue[state.session.index]);state.session.drafts[q.id]=draft(q).filter((_,i)=>i!==Number(b.dataset.removeSlot));save();renderPractice(false);return;}
    if(b.dataset.showWord){vocabShown.add(b.dataset.showWord);vocabResults();return;}
    if(b.dataset.knownWord){const id=b.dataset.knownWord;const i=state.knownWords.indexOf(id);if(i<0)state.knownWords.push(id);else state.knownWords.splice(i,1);save();if($('#word-dialog').open){b.textContent=i<0?'✓ 已掌握':'○ 标记掌握';b.setAttribute('aria-pressed',String(i<0));b.closest('.vocab-card').classList.toggle('known',i<0);}else vocabResults();return;}
    if(b.dataset.relatedWord){bankQuery=b.dataset.relatedWord;bankCategory='';bankSource='';bankStatus='';bankPage=1;$('#word-dialog').close();route('#bank');return;}
    const action=b.dataset.action;
    if(action==='quick')startSession(shuffled(D.questions).slice(0,10),'随机练习 · 10 题');
    if(action==='sample')startSession(D.questions.filter(q=>q.source.type==='sample'),'2024 春样题练习');
    if(action==='resume')route('#practice');
    if(action==='bank-sequence'||action==='bank-random')startSession(filteredBank(),view==='wrong'?'错题复习':view==='favorites'?'收藏练习':'筛选题目练习',action==='bank-random'?'random':'sequence');
    if(action==='submit')submit();
    if(action==='leave')route('#home');
    if(action==='reveal'){const s=state.session;const id=s.queue[s.index];s.revealed[id]=true;save();renderPractice(false);$('.answer-feedback')?.scrollIntoView({block:'nearest',behavior:'smooth'});}
    if(action==='next'){const s=state.session;if(s.index<s.queue.length-1)s.index++;else s.done=true;save();renderPractice();}
    if(action==='previous'){const s=state.session;s.index=Math.max(0,s.index-1);save();renderPractice();}
    if(action==='review-session'){const s=state.session;s.done=false;s.index=0;for(const id of s.queue)if(!s.results[id])s.revealed[id]=true;save();renderPractice();}
    if(action==='repeat-session'){const s=state.session;startSession(s.queue.map(id=>INDEX.get(id)),s.title,s.mode==='random'?'random':'sequence');}
    if(action==='repeat-wrong'){const s=state.session;startSession(s.queue.filter(id=>s.results[id]&&!s.results[id].correct).map(id=>INDEX.get(id)),'本组错题复习');}
    if(action==='export'){const blob=new Blob([JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='学位英语-学习记录-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('学习记录已导出。');}
    if(action==='reset-confirm')$('#reset-confirmation').innerHTML='<p>确认清除本机记录？此操作不会修改题库。</p><button class="button danger-button" data-action="reset-now">确认清除记录</button> <button class="button" data-action="reset-cancel">保留记录</button>';
    if(action==='reset-cancel')$('#reset-confirmation').innerHTML='';
    if(action==='reset-now'){state=DEFAULT();save();render();toast('学习记录已重置。');}
  });
  document.addEventListener('change',async event=>{
    const el=event.target;
    if(el.name==='answer'&&state.session){const id=state.session.queue[state.session.index];state.session.drafts[id]=[el.value];save();}
    if(el.dataset.slot){const id=state.session.queue[state.session.index];const a=draft(INDEX.get(id));a[Number(el.dataset.slot)]=el.value;state.session.drafts[id]=a;save();}
    if(el.id==='bank-category'||el.id==='bank-source'||el.id==='bank-status'){bankCategory=$('#bank-category').value;bankSource=$('#bank-source').value;bankStatus=$('#bank-status').value;bankPage=1;bankResults();}
    if(['vocab-group','vocab-status','vocab-hide'].includes(el.id)){vocabGroup=$('#vocab-group').value;vocabStatus=$('#vocab-status').value;vocabHide=$('#vocab-hide').checked;vocabShown.clear();vocabPage=1;vocabResults();}
    if(el.id==='import-file'&&el.files[0]){try{if(el.files[0].size>5_000_000)throw new Error('备份文件过大');const imported=validState(JSON.parse(await el.files[0].text()));state=imported;save();render();toast('学习记录已恢复。');}catch(e){toast('未导入：'+e.message);el.value='';}}
  });
  document.addEventListener('input',event=>{if(event.target.id==='bank-search'){bankQuery=event.target.value;bankPage=1;bankResults();}if(event.target.id==='vocab-search'){vocabQuery=event.target.value;vocabPage=1;vocabResults();}});
  document.addEventListener('submit',event=>{if(event.target.id==='lookup-form'){event.preventDefault();lookup($('#lookup-input').value);}});
  document.addEventListener('dblclick',event=>{if(event.target.closest('.english-text,.option-text,.reading-content')){const selection=window.getSelection()?.toString().trim();if(selection&&/^[a-zA-Z-]+$/.test(selection))lookup(selection);}});
  document.addEventListener('keydown',event=>{
    if(view!=='practice'||!state.session||state.session.done||$('#word-dialog').open||event.ctrlKey||event.metaKey||event.altKey||['INPUT','TEXTAREA','SELECT','BUTTON','A'].includes(document.activeElement?.tagName))return;
    const s=state.session;const q=INDEX.get(s.queue[s.index]);if(s.results[q.id]||s.revealed[q.id])return;
    if(event.key==='Enter'){event.preventDefault();submit();return;}
    const key=event.key.toUpperCase();if(q.kind==='single'&&q.options.some(o=>o.key===key)){event.preventDefault();s.drafts[q.id]=[key];save();const radio=$(`input[name="answer"][value="${key}"]`);if(radio)radio.checked=true;}
  });
  $('#close-word').addEventListener('click',()=>$('#word-dialog').close());
  $('#word-dialog').addEventListener('click',event=>{if(event.target===$('#word-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
  window.addEventListener('hashchange',render);
  render();
})();
