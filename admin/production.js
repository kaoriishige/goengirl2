(function(){
'use strict';const $=id=>document.getElementById(id);let stores=[],selectedJob=null,session=null,intent=crypto.randomUUID(),poll;const BASE='/admin/production-api';
let sourceLinks=[],localRequests=[],manualIntent=crypto.randomUUID();
const phases={IN_QUEUE:'順番待ち',IN_PROGRESS:'映像生成中',COMPLETED:'映像取得',queued:'受付済み',submitting:'映像送信中',generated:'映像保存済み',edited:'編集済み'};const phase=value=>phases[value]||'音声準備中';
const statusNames={draft:'制作データ保存済み',dispatching:'ワーカー起動中',dispatch_unknown:'起動結果の確認が必要',running:'制作中',prepared:'画像合成済み',awaiting_review:'確認待ち',approved:'両者承認済み',needs_attention:'対応が必要'};
function node(tag,text,cls){const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(cls)element.className=cls;return element;}
function error(e){$('error').textContent=e.message||String(e);$('error').hidden=false;}
async function token(){const user=window.GoenFirebase?.auth?.currentUser;if(!user)throw Error('Google管理者ログインを確認してください');return user.getIdToken();}
async function call(route,{method='GET',body}={}){const auth=await token(),headers={Authorization:'Bearer '+auth};if(method==='POST'){const response=await fetch(BASE+'/session',{headers,credentials:'same-origin',cache:'no-store'});const state=await response.json();if(!response.ok)throw Error(state.error||'ログインを確認できません');headers['Content-Type']='application/json';headers['X-CSRF-Token']=state.csrf;}
 const response=await fetch(BASE+route,{method,headers,credentials:'same-origin',cache:'no-store',...(body!==undefined?{body:JSON.stringify(body)}:{})});const result=await response.json();if(!response.ok)throw Error(result.error||'処理に失敗しました（'+response.status+'）');$('error').hidden=true;return result;}
const currentStore=()=>stores.find(store=>store.id===$('store').value);const characters=()=>[...document.querySelectorAll('input[name=character]:checked')].map(i=>i.value);const photoIds=()=>[...document.querySelectorAll('#photos input:checked')].map(i=>i.value);
const characterName=id=>[...document.querySelectorAll('input[name=character]')].find(input=>input.value===id)?.closest('label')?.textContent.trim()||id;
function changed(){intent=crypto.randomUUID();}
function showSource(){const source=currentStore();$('photos').replaceChildren();$('scenes').replaceChildren();$('save').disabled=true;$('build').disabled=!source;$('store-info').replaceChildren();if(!source)return;$('hashtags').value='';$('hook').value=source.name+'をご案内';$('caption').value=source.name+'を、ご縁ガールのキャラクターがご紹介します。';$('store-info').append(node('p',source.address),node('p','① データ元：'+(source.origin==='manual'?'手動入力 / 非公開保存':'紹介先台帳 / '+(source.origin||'shared_network_spots'))+' / 店舗ID：'+source.id+' / 閲覧可能写真：'+source.photos.length+'枚'),node('p','登録時の紹介元：'+(source.sourceStoreName||'未登録')+' / 企業ID：'+(source.sourceCompanyId||'未登録')),node('p','登録要望：'+(source.videoWish||'未登録')),node('p','特徴：'+source.features.join(' / ')),node('p',source.consented?'画像・URL利用許諾：登録あり':'画像・URL利用許諾を確認してください','hint'));
 renderLinks();$('openai-script').disabled=!session?.scriptEnabled;source.photos.forEach((photo,index)=>{const label=node('label',undefined,'photo'),check=document.createElement('input');check.type='checkbox';check.value=photo.id;check.checked=index===0;check.addEventListener('change',()=>{changed();$('save').disabled=true;});const img=document.createElement('img');img.src=photo.previewUrl||photo.url;img.alt=photo.caption||'店舗写真';label.append(check,img,node('span',photo.caption||'写真'+(index+1)));$('photos').append(label);});changed();autoSelectStoreCharacter(source).catch(()=>{});}
function scenes(manual=false){const source=currentStore(),photos=photoIds(),actors=characters(),mode=$('mode').value;if(!source||!actors.length||photos.length<(mode==='40s'?4:1))throw Error('店舗・出演者・必要枚数の写真を選択してください');if(mode==='40s'&&source.origin!=='manual'&&source.features.length<2)throw Error('40秒の台本には登録済みの特徴が2項目以上必要です');$('scenes').replaceChildren();
 const count=mode==='40s'?4:1;for(let index=0;index<count;index++){const card=node('div',undefined,'scene');card.dataset.index=index;card.append(node('h3','シーン'+(index+1)+'（'+(mode==='40s'?10:5)+'秒）'));
 const titleLabel=node('label','見出し'),title=document.createElement('input');title.className='scene-title';title.maxLength=60;title.value=manual?'':index===0?source.name:index===count-1?'素敵なご縁を':'お店の魅力';titleLabel.append(title);card.append(titleLabel);
 const imageLabel=node('label','使用する写真'),image=document.createElement('select');image.className='scene-photo';photos.forEach((id,i)=>{const option=node('option','写真'+(i+1));option.value=i;image.append(option);});image.value=Math.min(index,photos.length-1);imageLabel.append(image);card.append(imageLabel);
 const lines=count===1?actors:[index===count-1?actors.at(-1):actors[0]];lines.forEach(id=>{const label=node('label',characterName(id)+'の台詞'),text=document.createElement('textarea');text.dataset.character=id;text.maxLength=120;text.rows=2;text.value=manual?'':count===1?(characterName(id)+'です！'):index===0?source.name+'をご紹介します。':index===count-1?'みんなも素敵なご縁を見つけてね！':(source.features[index-1]||'').slice(0,100);label.append(text);card.append(label);});$('scenes').append(card);
 }$('save').disabled=session?.workflowMode!=='stage-review';changed();}
function sceneInput(){return [...document.querySelectorAll('#scenes .scene')].map(card=>({title:card.querySelector('.scene-title').value,imageIndex:Number(card.querySelector('.scene-photo').value),duration:$('mode').value==='40s'?10:5,dialogue:[...card.querySelectorAll('textarea')].map(t=>({characterId:t.dataset.character,text:t.value}))}));}
async function refresh(){const result=await call('/jobs');$('jobs').replaceChildren();for(const job of result.jobs){const button=node('button',(job.deliveryKind==='self'?'自社動画':job.deliveryKind==='referral'?'他店紹介動画':'既存案件')+' ｜ '+job.name+' / '+(statusNames[job.status]||job.status));button.type='button';if(job.id===selectedJob?.id)button.classList.add('selected');button.onclick=()=>loadJob(job.id).catch(error);$('jobs').append(button);}if(selectedJob)await loadJob(selectedJob.id,false);}
async function loadJob(id,render=true){const {job}=await call('/jobs/'+id);const changedVersion=selectedJob?.id!==id||selectedJob?.status!==job.status||selectedJob?.reviewSha256!==job.reviewSha256||selectedJob?.deliveryReady!==job.deliveryReady||JSON.stringify(selectedJob?.workflow)!==JSON.stringify(job.workflow)||JSON.stringify(selectedJob?.approvals)!==JSON.stringify(job.approvals)||selectedJob?.error!==job.error;selectedJob=job;if(render||changedVersion)showJob(job);else{const current=$('job-progress');if(current)current.textContent=job.scenes.map(s=>'シーン'+s.index+': '+phase(s.status)).join(' / ')||'準備待ち';}}
function actionButton(label,action,body,disabled=false){const button=node('button',label);button.disabled=disabled;button.onclick=async()=>{button.disabled=true;try{const result=await call('/jobs/'+selectedJob.id+'/'+action,{method:'POST',body:typeof body==='function'?body():body||{}});if(result.job){selectedJob=result.job;showJob(selectedJob);}await refresh();}catch(e){error(e);button.disabled=false;}};return button;}
function renderStageReviews(job,container){
 const flow=job.workflow;if(!flow)return;const panel=node('section',undefined,'stage-reviews');panel.append(node('h3','工程ごとの確認・承認'),node('p','承認すると次の工程を操作できます。次の工程や有料生成が自動で始まることはありません。','hint'));
 for(const stage of flow.stages){const box=node('section',undefined,'stage-review');box.dataset.stage=stage.id;box.append(node('h3',(flow.stages.indexOf(stage)+1)+'. '+stage.label+' / '+(stage.approved?'承認済み':stage.available?'確認・承認待ち':'前の工程の承認待ち')));
 if(!stage.available&&!stage.approved){box.append(node('p',stage.id==='video'&&!job.previewReady?'前の工程を承認し、動画を制作すると確認できます。':'前の工程の承認後に内容を確認できます。','hint'));panel.append(box);continue;}
 if(stage.id==='script'){box.append(node('p','冒頭2秒：'+job.record.hook));for(const scene of job.record.scenes||[])box.append(node('p',scene.title+' / 写真'+(scene.imageIndex+1)+' / '+scene.duration+'秒：'+scene.dialogue.map(d=>(d.characterId==='karino-milk'?'狩野みるく':'モーちゃん')+'「'+d.text+'」').join(' ')));}
 if(stage.id==='production'){const label=node('label','今回の動画制作を許可する予算上限（USD）'),budget=node('input');budget.type='number';budget.min='.01';budget.max=String(session?.maxJobBudgetUsd||3);budget.step='.01';budget.value=stage.approval?.budgetUsd||job.budgetUsd||(job.record.scenes?.[0]?.duration===5?.30:2);budget.id='stage-production-budget';budget.disabled=stage.approved||!stage.available;label.append(budget);box.append(label,node('p',job.previewReady?'保存済み動画の制作内容と予算を確認します。再生成・再課金は行いません。':'承認は制作開始の許可だけです。開始ボタンを押すまで生成・課金は行いません。','hint'));}
 if(stage.id==='video'){if(job.previewReady){const video=node('video');video.controls=true;video.playsInline=true;video.src=BASE+'/jobs/'+job.id+'/media/review.mp4';box.append(video,node('p','映像・音声・口形・字幕・店舗名を再生して確認してください。'));}else box.append(node('p','制作完了後、ここで動画を再生できます。'));}
 if(stage.id==='caption')box.append(node('p',job.record.caption));if(stage.id==='hashtags')box.append(node('p',(job.record.hashtags||[]).join(' ')));
 if(stage.rejection)box.append(node('p','修正依頼：'+stage.rejection.note,'error'));
 if(stage.approved)box.append(node('p','承認日時：'+stage.approval.at));else{const label=node('label'),check=node('input');check.type='checkbox';label.append(check,document.createTextNode('この工程の内容を確認しました'));box.append(label);const approve=actionButton(stage.label+'を承認','stage-review',()=>({stage:stage.id,contentHash:stage.contentHash,confirmed:check.checked,...(stage.id==='production'?{budgetUsd:Number($('stage-production-budget').value)}:{})}),!stage.available||['running','dispatching','dispatch_unknown'].includes(job.status));approve.dataset.stageApproval=stage.id;box.append(approve);}
 if(stage.available){const note=node('input');note.placeholder='修正が必要な理由';note.maxLength=1000;box.append(note,actionButton('修正が必要・ここで止める','stage-review',()=>({stage:stage.id,contentHash:stage.contentHash,decision:'reject',note:note.value}),['running','dispatching','dispatch_unknown'].includes(job.status)));}panel.append(box);
 }
 const videoApproved=flow.stages.find(s=>s.id==='video')?.approved;
 if(videoApproved){const edit=node('div');edit.append(node('h3','キャプション・ハッシュタグを修正'));const caption=node('textarea');caption.value=job.record.caption;caption.maxLength=2000;caption.rows=4;const tags=node('input');tags.value=(job.record.hashtags||[]).join(' ');tags.maxLength=1200;tags.disabled=!flow.stages.find(s=>s.id==='caption')?.approved;edit.append(node('label','キャプション'),caption,node('label','ハッシュタグ（空白区切り）'),tags,actionButton('投稿文の修正を保存（変更した工程以降は再承認）','social',()=>({packageHash:flow.packageHash,caption:caption.value,hashtags:tags.value.trim().split(/\s+/)})));const unsaved=node('p','','hint');edit.append(unsaved);caption.setAttribute('aria-label','修正後のキャプション');tags.setAttribute('aria-label','修正後のハッシュタグ');for(const input of [caption,tags])input.oninput=()=>{unsaved.textContent='変更は未保存です。修正を保存してから、工程ごとに承認してください。';for(const button of panel.querySelectorAll('[data-stage-approval="caption"],[data-stage-approval="hashtags"]'))button.disabled=true;for(const button of container.querySelectorAll('.approval button'))button.disabled=true;};panel.append(edit);}
 container.append(panel);
}
function showJob(job){const container=$('job-detail');container.replaceChildren(node('h3',job.name),node('p',job.cancelRequested&&job.status==='running'?'停止を要求しています':statusNames[job.status]||job.status,'status'));const progress=node('p',job.scenes.map(s=>'シーン'+s.index+': '+phase(s.status)).join(' / ')||'準備待ち','hint');progress.id='job-progress';container.append(progress,node('p','映像の推定 $'+Number(job.estimatedUsd).toFixed(4)+' / 予算余裕込み $'+Number(job.quoteReservedUsd).toFixed(4)+'（実請求額ではありません）','metric'));if(job.error)container.append(node('p',job.error,'error'));renderStageReviews(job,container);
 const busy=['dispatching','dispatch_unknown','running'].includes(job.status),finished=['awaiting_review','approved'].includes(job.status);container.append(actionButton('画像合成を準備（有料映像なし）','prepare',{},busy||finished||job.status==='prepared'||!job.workflow?.stages.find(s=>s.id==='script')?.approved));
 const label=node('label','この制作の予算上限（USD）'),budget=document.createElement('input');budget.type='number';budget.min='.01';budget.max=String(session?.maxJobBudgetUsd||3);budget.step='.01';budget.value=job.workflow?.stages.find(s=>s.id==='production')?.approval?.budgetUsd||job.budgetUsd||(job.record.scenes?.[0]?.duration===5?.30:2);label.append(budget);container.append(label);const paidLabel=node('label'),paid=document.createElement('input');paid.type='checkbox';paidLabel.append(paid,document.createTextNode('予算を確認し、有料映像生成を開始する'));container.append(paidLabel);
 const startLabel=job.record?.audioEngine==='minimax'?'MiniMax Speech 2.8 HD（AIクローン）で制作開始':(job.record?.audioEngine==='elevenlabs'?'ElevenLabs方式（固定Voice ID）で制作開始':'VOICEVOX方式で制作開始');const start=actionButton(startLabel,'generate',()=>{if(!paid.checked)throw Error('有料実行のチェックを入れてください');return {confirmPaid:true,budgetUsd:Number(budget.value)};},busy||finished||!session?.paidEnabled||(session?.activeBudgetCap??session?.monthlyCap)<=0||!job.workflow?.stages.find(s=>s.id==='production')?.approved);start.className='primary';container.append(start);if(!session?.paidEnabled||(session?.activeBudgetCap??session?.monthlyCap)<=0)container.append(node('p','現在、有料生成はサーバー側で停止しています。準備・確認用動画の閲覧はできます。','hint'));if(busy)container.append(actionButton('停止を要求','cancel'));
 const images=job.composites||[], clips=job.scenes.filter(scene=>scene.status==='edited').map(scene=>scene.index);
 for(const [title,indices,isVideo] of [['合成画像一覧',images,false],['生成動画一覧',clips,true]]){
  if(!indices.length)continue;
  container.append(node('h3',title));
  const gallery=node('div',undefined,'production-gallery');
  for(const index of indices){
   const card=node('figure'),media=node(isVideo?'video':'img');
   if(isVideo){media.controls=true;media.playsInline=true;media.preload='metadata';media.setAttribute('aria-label','シーン'+index+'の動画');}
   else media.alt='シーン'+index+'の合成画像';
   media.src=BASE+'/jobs/'+job.id+'/media/'+(isVideo?'scene-'+index+'.mp4':'composite-'+index+'.png');
   card.append(media,node('figcaption','シーン'+index));gallery.append(card);
  }
  container.append(gallery);
 }
 const revise=node('button','この台本を修正して新しい版を作る');revise.onclick=()=>{$('delivery-kind').value=job.deliveryKind||'referral';if(!$('store').querySelector('option[value="'+job.storeId+'"]')){error(Error('元の店舗が現在の登録一覧にありません'));return;}$('store').value=job.storeId;showSource();for(const check of document.querySelectorAll('#photos input'))check.checked=job.photoIds.includes(check.value);for(const check of document.querySelectorAll('input[name=character]'))check.checked=job.record.characters.some(c=>c.id===check.value);$('mode').value=job.record.scenes?.[0]?.duration===5?'5s':'40s';try{scenes();const cards=[...document.querySelectorAll('#scenes .scene')];job.record.scenes?.forEach((scene,i)=>{if(!cards[i])return;cards[i].querySelector('.scene-title').value=scene.title;cards[i].querySelector('.scene-photo').value=scene.imageIndex;cards[i].querySelectorAll('textarea').forEach(text=>text.parentElement.remove());for(const line of scene.dialogue){const label=node('label',characterName(line.characterId)+'の台詞'),text=node('textarea');text.dataset.character=line.characterId;text.value=line.text;text.maxLength=120;label.append(text);cards[i].append(label);}});$('hook').value=job.record.hook;$('caption').value=job.record.caption;$('hashtags').value=(job.record.hashtags||[]).join(' ');$('source-link').value=job.partnerLink?.id||'';$('edition').value=(job.record.edition+' 修正'+new Date().toISOString().slice(0,16)).slice(0,64);changed();$('scenes').scrollIntoView({behavior:'smooth'});}catch(e){error(e);}};container.append(revise);
 const retryOptions=[['合成画像を作り直す',images.length||job.status==='needs_attention'],['動画を再生成する',clips.length||job.status==='needs_attention']];
 for(const [label,available] of retryOptions){
  if(!available||busy)continue;
  const retry=node('button',label);
  retry.onclick=()=>{
   if(confirm('新しい制作版を開きます。元の版は残り、動画生成には新しい版での承認と予算確認が必要です。'))revise.click();
  };
  container.append(retry);
 }
 if(job.previewReady){container.append(node('h3','仮納品：サンプル動画・画像・投稿文'));if(!job.workflow){const legacyVideo=node('video');legacyVideo.controls=true;legacyVideo.playsInline=true;legacyVideo.src=BASE+'/jobs/'+job.id+'/media/review.mp4';container.append(node('p','保存済み動画の閲覧です。工程別の制作・承認には制作APIの更新が必要です。','hint'),legacyVideo);}const download=node('a','仮納品用のサンプル動画を保存','download');download.href=BASE+'/jobs/'+job.id+'/media/review.mp4';download.download='review.mp4';const message=node('a','確認依頼文を保存（動画を添付して手動送付）','download');message.href=BASE+'/jobs/'+job.id+'/media/review-message.txt';message.download='review-message.txt';const sample=node('a','サンプル画像を保存','download');sample.href=BASE+'/jobs/'+job.id+'/media/thumbnail.png';sample.download='thumbnail.png';const post=node('a','キャプション・ハッシュタグを保存','download');post.href=BASE+'/jobs/'+job.id+'/media/caption.txt';post.download='caption.txt';container.append(download,sample,post,message,node('p','修正依頼があれば「この台本を修正して新しい版を作る」から再制作し、新しいサンプルを仮納品してください。','hint'));for(const [role,title]of (job.deliveryKind==='self'?[['participant','依頼した設置店']]:[['participant','紹介先店舗'],['referrer','依頼した設置店']])){const box=node('div',undefined,'approval'),old=job.approvals[role];box.append(node('h3',title+'の承認受領記録'));if(old){box.append(node('p',old.reviewer+' / '+old.receivedAt));}else{const name=document.createElement('input');name.placeholder='承認を受け取った確認者名';name.maxLength=80;const received=node('label'),check=document.createElement('input');check.type='checkbox';received.append(check,document.createTextNode('この版の動画・投稿文の承認を受領しました'));box.append(name,received,actionButton('承認受領を記録','approve',()=>({role,reviewer:name.value,received:check.checked,reviewSha256:job.reviewSha256,packageHash:job.workflow?.packageHash}),!job.workflow?.complete));}container.append(box);}
 if(job.deliveryReady){const final=node('a','承認済みの本納品動画を保存','download primary');final.href=BASE+'/jobs/'+job.id+'/media/delivery.mp4';final.download='delivery.mp4';container.append(final);const social=node('a','承認したキャプション・ハッシュタグを保存','download');social.href=BASE+'/jobs/'+job.id+'/media/caption.txt';social.download='caption.txt';container.append(social);}}
}
let receivedProductionRequest;
let productionMode='manual';
let requestPhotoFiles=[];
async function showReceivedRequest() {
 const query=new URLSearchParams(location.search),shop=query.get('shop'),requestId=query.get('request');
 if(!shop||!requestId)return;
 const section=$('received-request'),content=$('received-request-content');
 section.hidden=false;
 content.textContent='店舗からの依頼を読み込んでいます…';
 try{
  const headers={Authorization:'Bearer '+await token()};
  let next='',match;
  do{
   const response=await fetch('/api/goen-map/admin/production-requests'+(next?'?after='+encodeURIComponent(next):''),{headers,cache:'no-store'});
   if(!response.ok)throw Error('制作依頼を取得できませんでした。');
   const data=await response.json();
   match=data.requests.find(item=>item.shopId===shop&&item.req.id===requestId);
   next=data.next;
  }while(!match&&next);
  if(!match)throw Error('選んだ制作依頼が見つかりませんでした。');
  const req=match.req;
  receivedProductionRequest=match;
  content.replaceChildren(node('h3',match.shopName),node('p','依頼ID：'+req.id),node('p','企画：'+(req.theme||'未指定')),node('p','制作要望：'+(req.video_wish||'未指定')));
  for(const [label,value] of [['公式サイト',req.hp_url],['Google',req.google_url],['SNS',req.sns_url]]){
   for(const raw of String(value||'').split(/\r?\n/).filter(Boolean)){
    const url=new URL(raw);
    if(!['https:','http:'].includes(url.protocol))continue;
    const link=node('a',label+'：'+url.href);
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    const line=node('p');line.append(link);content.append(line);
   }
  }
  const receivedFiles=[];
  if(req.images?.length){
   const photos=node('ul');
   for(const photo of req.images){
    const item=node('li',photo.fileName+'：'+photo.comment);
    photos.append(item);
    if(!photo.photoSaved)continue;
    const path='/api/goen-map/admin/stores/'+encodeURIComponent(shop)+'/production-requests/'+encodeURIComponent(requestId)+'/photo/'+photo.slot;
    try{
     const response=await fetch(path,{headers,cache:'no-store'});
     if(!response.ok){
      const failure=await response.json().catch(()=>({}));
      throw Error('写真を取得できません（'+response.status+'）'+(failure.error?'：'+failure.error:''));
     }
     const blob=await response.blob();
     receivedFiles.push(new File([blob],photo.fileName,{type:'image/jpeg'}));
     const img=node('img');img.alt=photo.fileName;img.style.cssText='display:block;max-width:100%;max-height:180px;object-fit:contain';
     const imageUrl=URL.createObjectURL(blob);
     img.addEventListener('load',()=>URL.revokeObjectURL(imageUrl),{once:true});
     img.addEventListener('error',()=>{
      URL.revokeObjectURL(imageUrl);
      item.append(node('p','画像を表示できませんでした。','hint'));
     },{once:true});
     img.src=imageUrl;item.append(img);
    }catch(e){item.append(node('p',e.message,'hint'));}
   }
   content.append(photos);
   if(req.images.some(photo=>!photo.photoSaved))content.append(node('p','画像本体が届いていない写真は、元画像を追加してください。','hint'));
  }
  $('delivery-kind').value='self';
  $('company-id').value=match.shopId;
  $('company-name').value=match.shopName;
  $('request-id').value=req.id;
  $('request-wish').value=[req.theme,req.video_wish].filter(Boolean).join(' / ').slice(0,1500);
  $('manual-name').value=match.shopName;
  $('manual-wish').value=$('request-wish').value;
  const source=stores.find(item=>item.id===match.shopId);
  if(source){$('store').value=source.id;showSource();}
  const automatic=node('button','自動制作：写真から台本を作る');
  const manual=node('button','手動制作：写真・台詞を自分で選ぶ');
  automatic.type=manual.type='button';
  const result=node('p','','hint');
  result.setAttribute('role','status');
  automatic.onclick=()=>{
   result.textContent='';
   productionMode='automatic';
   if(receivedFiles.length){prepareRequestPhotos();return;}
   try{
    const selected=currentStore()||source;
    if(!selected||!selected.photos.length)
     throw Error('制作に使える写真がありません。手動制作で画像を追加するか、制作元データを選んでください。');
    $('store').value=selected.id;
    showSource();
    const needed=$('mode').value==='40s'?4:1;
    [...document.querySelectorAll('#photos input[type="checkbox"]')].slice(0,needed).forEach(input=>input.checked=true);
    scenes();
    result.textContent='台本の下書きを作りました。内容を確認し、必要なら修正してから制作データを保存してください。';
    $('scenes').scrollIntoView({behavior:'smooth',block:'start'});
   }catch(e){result.textContent=e.message;}
  };
  manual.onclick=()=>{productionMode='manual';prepareRequestPhotos();};
  function prepareRequestPhotos(){
   $('manual-save').textContent=productionMode==='automatic'?'写真を保存して台本の下書きを作る':'写真を保存して手動編集へ';
   section.append($('manual-input'));
   $('manual-input').open=true;
   requestPhotoFiles=receivedFiles.slice(0,5);
   if(requestPhotoFiles.length&&!$('manual-photos').files.length){
    renderManualPhotoPreviews(requestPhotoFiles);
    $('manual-status').textContent='依頼の写真'+requestPhotoFiles.length+'枚を選択しました。利用権限を確認し、下の保存ボタンを押してください。';
   }
   $('manual-input').scrollIntoView({behavior:'smooth',block:'start'});
   $('manual-name').focus({preventScroll:true});
  };
  const actions=node('div',undefined,'approval');
  actions.append(automatic,manual,result);
  content.append(actions);
 }catch(e){content.textContent=e.message;}
}
function addCharacterOption(character,selected=false){
 const options=$('custom-characters');
 const existing=[...options.querySelectorAll('input')].find(input=>input.value===character.id);
 if(existing){if(selected)existing.checked=true;return;}
 const label=node('label'),input=node('input');
 input.type='checkbox';input.name='character';input.value=character.id;input.checked=selected;
 input.onchange=()=>{changed();$('save').disabled=true;};
 label.append(input,document.createTextNode(' '+character.name));options.append(label);
}
let registeredCustomCharacters=[];
let storeOverridesCache=null;
async function loadStoreOverridesOnce(){
 if(storeOverridesCache)return storeOverridesCache;
 try{
  const r=await fetch('/.netlify/functions/store-wallpaper?type=store-overrides',{cache:'no-store'});
  if(r.ok){const j=await r.json();storeOverridesCache=j.overrides||{};return storeOverridesCache;}
 }catch(_){}
 return {};
}
async function resolveStoreShopIdForCharacter(source){
 const directCandidates=[source?.id,source?.sourceCompanyId,$('company-id')?.value,receivedProductionRequest?.shopId].map(v=>String(v||'').trim()).filter(Boolean);
 for(const id of directCandidates){
  if(/^C\d{3,}$/i.test(id))return id.toUpperCase();
 }
 const overrides=await loadStoreOverridesOnce();
 const targetName=String(source?.name||$('company-name')?.value||'').trim();
 if(targetName){
  for(const [sid,ov]of Object.entries(overrides)){
   if(ov&&!ov.deleted&&String(ov.name||'').trim()===targetName)return sid;
  }
 }
 return '';
}
async function autoSelectStoreCharacter(source){
 const status=$('character-status');
 const shopId=await resolveStoreShopIdForCharacter(source);
 if(!shopId)return;
 const charUrl='/.netlify/functions/store-wallpaper?type=character&storeId='+encodeURIComponent(shopId);
 const res=await fetch(charUrl,{cache:'no-store'});
 if(!res.ok)return;
 const blob=await res.blob();
 const charLabel=(String(source?.name||shopId).trim().slice(0,28)+' 専用キャラ').slice(0,40);
 let targetChar=registeredCustomCharacters.find(c=>c.name===charLabel);
 if(!targetChar){
  if(status)status.textContent=charLabel+' を自動読み込みしています…';
  const objUrl=URL.createObjectURL(blob);
  try{
   const img=new Image();img.src=objUrl;await img.decode();
   let data='';
   for(const maxSide of [1024,768,512]){
    const canvas=node('canvas'),scale=Math.min(1,maxSide/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    const candidate=canvas.toDataURL('image/png');
    if(candidate.length<=733360){data=candidate;break;}
   }
   if(!data)throw Error('店舗専用キャラクター画像のサイズ圧縮に失敗しました');
   const created=await call('/characters',{method:'POST',body:{name:charLabel,image:data}});
   targetChar=created.character;
   registeredCustomCharacters=registeredCustomCharacters.filter(c=>c.id!==targetChar.id).concat(targetChar);
  }finally{URL.revokeObjectURL(objUrl);}
 }
 for(const input of document.querySelectorAll('input[name="character"]')){
  input.checked=false;
 }
 addCharacterOption(targetChar,true);
 changed();
 $('save').disabled=true;
 if(status)status.textContent='✨ 店舗専用キャラクター「'+targetChar.name+'」を自動選択しました（音声：狩野みるく統一音声）';
}
async function loadCharacters(){
 try{
  const {characters}=await call('/characters');
  registeredCustomCharacters=Array.isArray(characters)?characters:[];
  registeredCustomCharacters.forEach(character=>addCharacterOption(character));
  $('character-save').disabled=false;
 }catch(e){$('character-status').textContent='キャラクター一覧を取得できません。制作APIへの接続を確認してください。';}
}
$('character-save').onclick=async()=>{
 const button=$('character-save'),status=$('character-status'),name=$('character-name').value.trim(),file=$('character-file').files[0];
 button.disabled=true;
 try{
  if(!name||!file)throw Error('名前と立ち絵PNGを選んでください。');
  if(characters().length>=3)throw Error('出演は3体までです。選択を1体外してから追加してください。');
  if(file.size>20*1024*1024)throw Error('20MB以内のPNGを選んでください。');
  const url=URL.createObjectURL(file);
  try{
   const image=new Image();image.src=url;await image.decode();
   const canvas=node('canvas'),scale=Math.min(1,1024/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL('image/png');
   if(data.length>733360)throw Error('画像を保存できる大きさに縮小してください。');
   const {character}=await call('/characters',{method:'POST',body:{name,image:data}});
   addCharacterOption(character,true);changed();$('save').disabled=true;
   $('character-name').value='';$('character-file').value='';
   status.textContent=character.name+'を登録し、出演に追加しました。台本に反映してください。';
  }finally{URL.revokeObjectURL(url);}
 }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
};
async function initialize(){session=await call('/session');await loadCharacters();$('manual-save').disabled=!session.manualInputEnabled;$('manual-status').textContent=session.manualInputEnabled?'手動入力に対応しています。写真は非公開で保存します。':'制作APIの更新待ちです。手動入力機能はまだ本番で利用できません。';$('connection').textContent='管理者: '+session.email+' / '+session.model+' '+session.resolution+' / '+(session.paidEnabled?'制作ワーカー接続済み':'準備・閲覧モード')+(session.budgetMode==='test'?' / 今回の本番テスト総枠 $'+session.testBudgetUsd+'（動画・台本の予約額合算、月次更新なし）':' / 月間予算上限 $'+session.monthlyCap)+' / 残り予約枠 $'+Number(session.budgetRemainingUsd??session.activeBudgetCap??session.monthlyCap).toFixed(2)+' / 1本上限 $'+(session.maxJobBudgetUsd||3);$('auto-status').textContent='工程ごとの承認モードです。対象確認は資料を調べるだけで、制作・課金は始まりません。';$('auto-scan').disabled=session.workflowMode!=='stage-review';if(session.workflowMode!=='stage-review')$('connection').textContent+=' / 制作API更新待ち：新しい制作操作は停止しています';sourceLinks=session.workflowMode==='stage-review'?(await call('/source-links')).links:[];loadLocalRequests();const data=await call('/stores');stores=data.stores;$('store').replaceChildren(node('option','店舗を選択してください'));$('store').firstChild.value='';for(const source of stores){const option=node('option',source.name);option.value=source.id;$('store').append(option);}$('store').disabled=false;
 const source=stores.find(item=>item.id===receivedProductionRequest?.shopId);
 if(source&&!currentStore()){$('store').value=source.id;showSource();}
 await refresh();clearInterval(poll);poll=setInterval(()=>{if(selectedJob)loadJob(selectedJob.id,false).catch(error);},5000);}
function renderLinks(){const selected=$('source-link').value;$('source-link').replaceChildren(node('option','照合なし'));$('source-link').firstChild.value='';for(const link of sourceLinks.filter(x=>x.spotId===currentStore()?.id)){const o=node('option',link.companyName+' / '+link.requestId);o.value=link.id;$('source-link').append(o);}if(sourceLinks.some(x=>x.id===selected&&x.spotId===currentStore()?.id))$('source-link').value=selected;}
function loadLocalRequests(){try{const db=JSON.parse(localStorage.getItem('goen_girl_video_production_db_v1')||'{}');localRequests=Array.isArray(db.requests)?db.requests:[];}catch{localRequests=[];}$('local-request').replaceChildren(node('option','選択または下にIDを入力'));$('local-request').firstChild.value='';localRequests.forEach((r,i)=>{const o=node('option',(r.store_name||r.store_id||'店舗')+' / '+(r.theme||r.id));o.value=String(i);$('local-request').append(o);});}
$('local-request').onchange=()=>{const r=localRequests[Number($('local-request').value)];if($('local-request').value===''||!r)return;$('company-id').value=r.store_id||'';$('company-name').value=r.store_name||'';$('request-id').value=r.id||'';$('request-wish').value=[r.theme,r.appeal_points].filter(Boolean).join(' / ');$('link-status').textContent='端末内の依頼を読み込みました。写真ファイル名はクラウドの写真として扱いません。';$('link-confirm').checked=false;};
$('link-save').onclick=async()=>{try{if(!currentStore())throw Error('先に登録店舗を選択してください');const {link}=await call('/source-links',{method:'POST',body:{spotId:currentStore().id,companyId:$('company-id').value,companyName:$('company-name').value,requestId:$('request-id').value,requestWish:$('request-wish').value,confirmed:$('link-confirm').checked}});sourceLinks=sourceLinks.filter(x=>x.id!==link.id).concat(link);renderLinks();$('source-link').value=link.id;$('link-status').textContent='照合記録を保存しました。制作データにこの企業ID・依頼IDを引き継ぎます。';changed();}catch(e){error(e);}};
$('source-link').onchange=changed;
$('delivery-kind').onchange=changed;
$('openai-script').onclick=async()=>{const button=$('openai-script');button.disabled=true;try{if(!$('script-paid').checked)throw Error('台本APIの料金を確認してチェックしてください');if($('mode').value!=='40s')throw Error('40秒を選び、写真4枚を選択してください');const {script}=await call('/scripts',{method:'POST',body:{intentId:intent,confirmPaid:$('script-paid').checked,spotId:currentStore()?.id,sourceLinkId:$('source-link').value||undefined,photoIds:photoIds(),characterIds:characters()}});scenes();const cards=[...document.querySelectorAll('#scenes .scene')];script.scenes.forEach((s,i)=>{const card=cards[i];card.querySelector('.scene-title').value=s.title;card.querySelector('.scene-photo').value=s.imageIndex;card.querySelectorAll('textarea').forEach(t=>t.parentElement.remove());for(const line of s.dialogue){const label=node('label',characterName(line.characterId)+'の台詞'),text=node('textarea');text.dataset.character=line.characterId;text.value=line.text;text.maxLength=120;label.append(text);card.append(label);}});$('hook').value=script.hook;$('caption').value=script.caption;$('hashtags').value=script.hashtags.join(' ');changed();}catch(e){error(e);}finally{button.disabled=!session?.scriptEnabled;}};
async function compressedPhoto(file){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('写真は20MB以内のJPEG・PNG・WebPで指定してください');const bitmap=await createImageBitmap(file);try{if(bitmap.width<64||bitmap.height<64)throw Error('写真は縦横64px以上で指定してください');const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.max(64,Math.round(bitmap.width*ratio));canvas.height=Math.max(64,Math.round(bitmap.height*ratio));const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);for(const quality of [.86,.72,.58,.42]){const data=canvas.toDataURL('image/jpeg',quality);if((data.length-data.indexOf(',')-1)*.75<=450000)return data;}throw Error('写真を450KB以内に圧縮できませんでした。写真を小さくして選び直してください');}finally{bitmap.close();}}
$('manual-input').addEventListener('input',()=>{manualIntent=crypto.randomUUID();});if(location.hash==='#manual-input')$('manual-input').open=true;
$('manual-save').onclick=async()=>{const button=$('manual-save');button.disabled=true;try{if(!session?.manualInputEnabled)throw Error('手動入力に対応した制作APIの更新が必要です');if(!$('manual-name').reportValidity())return;const chosen=[...$('manual-photos').files];const files=chosen.length?chosen:requestPhotoFiles;if(files.length<1||files.length>5)throw Error('写真を1〜5枚選択してください');if(!$('manual-rights').checked)throw Error('情報・写真の利用権限を確認してください');const features=$('manual-features').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),captions=$('manual-photo-captions').value.split(/\r?\n/);if(features.some(x=>x.length>200)||features.length>10||captions.some(x=>x.length>200))throw Error('特徴・写真説明は各200文字以内、特徴は10項目以内で入力してください');const images=[];for(let i=0;i<files.length;i++){$('manual-status').textContent='写真を準備しています '+(i+1)+'/'+files.length;images.push(await compressedPhoto(files[i]));}let {source}=await call('/manual-sources',{method:'POST',body:{intentId:manualIntent,name:$('manual-name').value,address:$('manual-address').value,category:$('manual-category').value,features,videoWish:$('manual-wish').value,rightsConfirmed:true}});for(let i=0;i<images.length;i++){$('manual-status').textContent='写真を非公開保存・再取得確認しています '+(i+1)+'/'+images.length;({source}=await call('/manual-sources/'+source.id.slice(7)+'/photos',{method:'POST',body:{dataUrl:images[i],caption:captions[i]||files[i].name.slice(0,200)}}));}stores=stores.filter(x=>x.id!==source.id).concat(source);if(!$('store').querySelector('option[value="'+source.id+'"]')){const option=node('option',source.name+'（手動入力）');option.value=source.id;$('store').append(option);}$('store').disabled=false;$('store').value=source.id;$('mode').value=source.photos.length>=4?'40s':'5s';showSource();for(const checkbox of document.querySelectorAll('#photos input'))checkbox.checked=true;if(receivedProductionRequest){
 const {shopId,shopName,req}=receivedProductionRequest;
 const {link}=await call('/source-links',{method:'POST',body:{spotId:source.id,companyId:shopId,companyName:shopName,requestId:req.id,requestWish:$('request-wish').value,confirmed:true}});
 sourceLinks=sourceLinks.filter(x=>x.id!==link.id).concat(link);
 renderLinks();
 $('source-link').value=link.id;
}
$('manual-status').textContent='写真を保存し、制作素材として選択しました。';
if(characters().length){
 scenes(productionMode==='manual');
 $('manual-status').textContent=productionMode==='automatic'?'依頼写真から台本の下書きを作りました。':'写真を保存しました。場面ごとの見出し・写真・台詞を入力してください。';
 $('scenes').scrollIntoView({behavior:'smooth',block:'start'});
}else $('store-info').scrollIntoView({behavior:'smooth'});}catch(e){error(e);$('manual-status').textContent='保存が完了していません。表示されたエラーを確認して再試行してください。';}finally{button.disabled=!session?.manualInputEnabled;}};
$('auto-scan').onclick=async()=>{const b=$('auto-scan');b.disabled=true;try{const result=await call('/automation/preview');$('auto-result').replaceChildren();for(const item of result.items){$('auto-result').append(node('p',item.name+'：'+(item.status==='ready'?'制作可能 / 映像見積 $'+item.estimatedUsd.toFixed(2):item.status==='existing'?'既存の制作があります：'+(statusNames[item.jobStatus]||item.jobStatus||'確認してください'):item.reason||item.status)));}if(!result.items.length)$('auto-result').append(node('p','対象店舗がありません'));}catch(e){error(e);}finally{b.disabled=false;}};
$('store').onchange=showSource;$('mode').onchange=()=>{changed();$('save').disabled=true;};if($('audio-engine'))$('audio-engine').onchange=changed;$('build').onclick=()=>{try{scenes(false);}catch(e){error(e);}};$('refresh').onclick=()=>refresh().catch(error);$('save').onclick=async()=>{const button=$('save');button.disabled=true;try{const source=currentStore();if(!source)throw Error('店舗を選択してください');const selectedEngine=$('audio-engine')?.value;const result=await call('/jobs',{method:'POST',body:{intentId:intent,deliveryKind:$('delivery-kind').value,sourceLinkId:$('source-link').value||undefined,hashtags:$('hashtags').value.trim()?$('hashtags').value.trim().split(/\s+/):undefined,spotId:source.id,mode:$('mode').value,...(selectedEngine&&selectedEngine!=='voicevox'?{audioEngine:selectedEngine}:{}),photoIds:photoIds(),characterIds:characters(),scenes:sceneInput(),hook:$('hook').value,caption:$('caption').value,edition:$('edition').value}});selectedJob=result.job;showJob(selectedJob);await refresh();}catch(e){error(e);}finally{button.disabled=false;}};
for(const id of ['edition','hook','caption','hashtags','scenes'])$(id).addEventListener('input',changed);for(const checkbox of document.querySelectorAll('input[name=character]'))checkbox.addEventListener('change',()=>{$('save').disabled=true;changed();});
const auth=window.GoenFirebase?.auth;if(auth)auth.onAuthStateChanged(user=>{if(user){showReceivedRequest();initialize().catch(error);}else $('connection').textContent='管理者ログインが必要です。管理者ログイン画面から入り直してください。';});else error(Error('Firebase認証を読み込めません'));

let manualPhotoUrls = [];
function renderManualPhotoPreviews(files) {
 for(const url of manualPhotoUrls) URL.revokeObjectURL(url);
 manualPhotoUrls = [];
 const previews = $('manual-photo-previews');
 previews.replaceChildren();
 for(const file of [...files].slice(0,5)){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))continue;
  const url=URL.createObjectURL(file);
  manualPhotoUrls.push(url);
  const photo=node('img');
  photo.src=url;
  photo.alt=file.name;
  photo.style.cssText='width:100%;max-height:180px;object-fit:contain';
  const card=node('figure');
  card.style.margin='0';
  card.append(photo,node('figcaption',file.name));
  previews.append(card);
 }
 }
$('manual-photos').addEventListener('change', event => renderManualPhotoPreviews(event.target.files));
})();
