const $=s=>document.querySelector(s);
const messages=$('#messages');
const conversation=[];
let sending=false;
let lastReply='';
let installPrompt=null;
function addMessage(kind,text){const el=document.createElement('div');el.className=`msg ${kind}`;const label=document.createElement('b');label.textContent=kind==='bot'?'JARVIS':'أنتِ';const p=document.createElement('p');p.textContent=text;el.append(label,p);messages.append(el);messages.scrollTop=messages.scrollHeight;return el;}
function setStatus(text){$('#systemState').textContent=text;}
$('#chatForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const value=$('#prompt').value.trim();
  if(!value||sending)return;
  addMessage('user',value);conversation.push({role:'user',content:value});$('#prompt').value='';
  sending=true;$('#sendBtn').disabled=true;setStatus('جاري الاتصال بالمحرك السحابي…');
  const pending=addMessage('bot','جارٍ التفكير…');
  try{
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:conversation.slice(-12)})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'حدث خطأ أثناء الاتصال.');
    pending.querySelector('p').textContent=data.reply;
    lastReply=data.reply;
    conversation.push({role:'assistant',content:data.reply});
    setStatus('متصل — جاهز للمساعدة');
  }catch(err){pending.querySelector('p').textContent=err.message||'تعذّر الاتصال بالخادم.';conversation.pop();setStatus('الاتصال غير متاح حالياً');}
  finally{sending=false;$('#sendBtn').disabled=false;$('#prompt').focus();}
});
$('#clearChat').addEventListener('click',()=>{messages.replaceChildren();conversation.length=0;lastReply='';addMessage('bot','تم بدء محادثة جديدة. كيف أساعدك؟');setStatus('بانتظار أوامرك');});
$('#speakBtn').addEventListener('click',()=>{if(!lastReply){setStatus('لا يوجد رد لقراءته بعد.');return}if(!('speechSynthesis'in window)){setStatus('القراءة الصوتية غير مدعومة في هذا المتصفح.');return}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(lastReply);utterance.lang='ar';utterance.rate=1;utterance.onstart=()=>setStatus('JARVIS يتحدث الآن…');utterance.onend=()=>setStatus('انتهى الرد الصوتي');speechSynthesis.speak(utterance)});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('#installBtn').hidden=false});
$('#installBtn').addEventListener('click',async()=>{if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return}alert('على iPhone وiPad: افتحي الموقع في Safari، اضغطي زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». على Android: افتحي قائمة المتصفح واختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». على الكمبيوتر: استخدمي زر التثبيت الذي يظهر بجانب عنوان الموقع إذا كان متاحاً.');});
$('#installBtn').hidden=true;
const taskKey='jarvis-ultra-tasks-v1';let tasks=[];try{tasks=JSON.parse(localStorage.getItem(taskKey)||'[]')}catch{}
function renderTasks(){const list=$('#taskList');list.replaceChildren();tasks.forEach((t,i)=>{const li=document.createElement('li');const cb=document.createElement('input');cb.type='checkbox';cb.checked=t.done;cb.addEventListener('change',()=>{tasks[i].done=cb.checked;saveTasks()});const span=document.createElement('span');span.textContent=t.text;if(t.done)span.className='done';const del=document.createElement('button');del.type='button';del.textContent='×';del.className='ghost';del.addEventListener('click',()=>{tasks.splice(i,1);saveTasks()});li.append(cb,span,del);list.append(li)});}
function saveTasks(){localStorage.setItem(taskKey,JSON.stringify(tasks));renderTasks()}
$('#taskForm').addEventListener('submit',e=>{e.preventDefault();const v=$('#taskInput').value.trim();if(!v)return;tasks.push({text:v,done:false});$('#taskInput').value='';saveTasks()});renderTasks();
const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
$('#micBtn').addEventListener('click',()=>{if(!SpeechRecognition){setStatus('الإملاء الصوتي غير مدعوم في هذا المتصفح.');return}const rec=new SpeechRecognition();rec.lang='ar';rec.interimResults=false;rec.onstart=()=>setStatus('أستمع الآن…');rec.onresult=e=>{$('#prompt').value=e.results[0][0].transcript;setStatus('تم تحويل الصوت إلى نص')};rec.onerror=()=>setStatus('تعذّر استخدام الميكروفون؛ تحققي من إذن المتصفح.');rec.start()});
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
