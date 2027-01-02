// The player inside a post, and the bar that keeps the song going on every page. One sound for the whole app. The line is written from the sound itself: each stroke is the loudness measured
// at that moment while it plays. Parts nobody has played stay a thin thread, so jumping ahead leaves an honest gap.
import{lookup}from'./music.js';
import{from}from'./light.js';
import{small}from'./snap.js';
import*as songs from'./songs.js';
import{count}from'./streams.js';
const NS='http://www.w3.org/2000/svg',N=96,calm=matchMedia('(prefers-reduced-motion: reduce)');
const P={play:'M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z',pause:'M7 4.5h3.2v15H7zM13.8 4.5H17v15h-3.2z',again:'M12 5a7 7 0 1 1-6.7 9h2.6A4.6 4.6 0 1 0 12 7.4V11L6.4 6.2 12 1.5z',x:'M6 6l12 12M18 6L6 18'};
const svg=(d)=>{const s=document.createElementNS(NS,'svg'),p=document.createElementNS(NS,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d',d);s.append(p);return s};
const el=(t,o={},...k)=>{const n=document.createElement(t);for(const[a,v]of Object.entries(o))a in n&&a!=='list'?n[a]=v:n.setAttribute(a,v);n.append(...k.filter(Boolean));return n};
export const clock=(s)=>Number.isFinite(s)&&s>=0?`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`:'';
const spoken=(s)=>`${Math.floor(s/60)} minutes ${Math.floor(s%60)} seconds`;

function draw(c,marks,at){
  const w=c.clientWidth,h=c.clientHeight,d=Math.min(devicePixelRatio||1,2);if(!w)return;
  if(c.width!==Math.round(w*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  const g=c.getContext('2d'),step=w/N,b=Math.max(1.6,step*.56);g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);
  for(let i=0;i<N;i++){const m=marks[i],x=i*step+(step-b)/2,past=(i+1)/N<=at;
    g.fillStyle=m?(past?'#fff':'#ffffff70'):'#ffffff38';const t=m?Math.max(3,m*(h-10)):2;g.beginPath();g.roundRect?g.roundRect(x,(h-t)/2,b,t,b/2):g.rect(x,(h-t)/2,b,t);g.fill()}
  if(at>0&&at<1){g.fillStyle='#fff';g.fillRect(at*w-1,3,2,h-6)}
}

// One object for each song, so the card, the bar and every repaint speak about the same one.
const all=new Map(),getting=new Map();
/** The song behind a link. What we know so far may only be its title. */
export const songAt=({url,title='',site})=>{if(!all.has(url))all.set(url,{url,title:title||'A song',artist:'',site,cover:'',long:0,audio:''});return all.get(url)};
/** Asks for the rest: cover, artist, length and where the sound is. Gives false when it is gone or not for everyone. */
export function fill(s){if(s.audio)return Promise.resolve(true);if(!getting.has(s)){const g=(s.site==='SONGCHAINN'?songs.find(s.url).catch(()=>null):Promise.resolve(null)).then((x)=>x??lookup(s.url)).then((x)=>{if(!x)return false;Object.assign(s,{title:x.title||s.title,artist:x.artist,cover:x.cover,long:x.long||0,audio:x.audio});for(const b of document.querySelectorAll('.sp'))if(b.song===s)b.dress();bar();return true});getting.set(s,g);g.finally(()=>getting.delete(s)).catch(()=>{})}return getting.get(s)}
let saySomething=()=>{};
export const onSay=(f)=>{saySomething=f};
let ended=()=>{},changed=()=>{};
/** Called when a song has played to its end, and when another song takes over. */
export const onEnd=(f)=>{ended=f},onChange=(f)=>{changed=f};
/** For another card that shows a song. It needs .sp, .song, paint() and dress(). */
export const watch=(box)=>{size.observe(box);eye.observe(box)};

export function card(s,post){
  const box=el('div',{className:'sp'}),key=el('button',{type:'button',className:'sp-key'}),c=el('canvas',{'aria-hidden':'true'}),t=el('span',{className:'t'}),side=el('span');
  const at=el('input',{type:'range',min:0,max:1000,value:0,step:5});
  const art=el('div',{className:'sp-art'}),name=el('b',{dir:'auto'}),by=el('span',{dir:'auto'});
  box.append(el('div',{className:'sp-in'},art,el('div',{className:'sp-top'},name,by),key,
    el('div',{className:'sp-low'},el('div',{className:'sp-line'},c,at),el('div',{className:'sp-foot'},t,side))));
  const say=el('span',{className:'sr',role:'status'});box.append(say);
  box.song=s;if(post)s.post=post;
  box.dress=()=>{name.textContent=s.title;by.textContent=s.artist;at.setAttribute('aria-label',`Place in ${s.title}`);if(s.cover&&!art.firstChild)art.append(from(s.cover,{wide:640}));key.is='';box.paint()};
  box.paint=()=>{
    const v=tune.view(s),long=v.long||s.long||0,p=long?v.now/long:0;box.dataset.s=v.state;
    if(key.is!==v.state){key.is=v.state;const go=v.state==='playing'||v.state==='getting';key.replaceChildren(svg(P[go?'pause':v.state==='ended'||v.state==='failed'?'again':'play']));
      key.setAttribute('aria-label',`${{playing:'Pause',getting:'Stop getting',ended:'Play again:',failed:'Try again:'}[v.state]||'Play'} ${s.title}${s.artist?` by ${s.artist}`:''}`);
      side.replaceChildren(v.state==='ended'&&post?el('button',{type:'button',textContent:'Say something about it',onclick:()=>saySomething(post)}):el('a',{href:s.url,target:'_blank',rel:'noopener noreferrer nofollow ugc',textContent:`${v.state==='failed'?'Open':'Listen'} on ${s.site}`}));
      say.textContent={getting:'Getting the song',failed:'This song would not play',ended:'The song has ended'}[v.state]||''}
    t.replaceChildren(...(v.state==='getting'?[v.slow?'Still getting it':'Getting the song']:v.state==='failed'?['It would not play']:v.state==='idle'?[long?clock(long):'Press play']:[el('em',{textContent:clock(v.now)}),` / ${clock(long)}`]));
    key.style.setProperty('--l',v.state==='playing'?(v.level||0).toFixed(2):0);
    at.disabled=!long||v.state==='idle'||v.state==='failed'||v.state==='getting';if(document.activeElement!==at||!at.held)at.value=p*1000;at.setAttribute('aria-valuetext',`${spoken(v.now||0)} of ${spoken(long)}`);
    draw(c,v.marks,v.state==='ended'?1.01:p)};
  key.onclick=()=>tune.press(s);at.onpointerdown=()=>{at.held=true};at.onpointerup=at.onpointercancel=()=>{at.held=false};at.oninput=()=>tune.seek(at.value/1000);
  size.observe(box);eye.observe(box);box.dress();return box}
const size=new ResizeObserver((l)=>{for(const e of l)if(e.target.isConnected)e.target.paint();else size.unobserve(e.target)});

const sound=new Audio();sound.crossOrigin='anonymous';sound.preload='none';count(sound,()=>tune.song?.url,{again:true});
/** Called when a whole song starts. */
export const onPlay=(f)=>sound.addEventListener('play',f);
let ctx,ear,buf;
function listen(){if(ctx)return ctx.resume();try{ctx=new(window.AudioContext||window.webkitAudioContext)();ear=ctx.createAnalyser();ear.fftSize=1024;buf=new Uint8Array(1024);ctx.createMediaElementSource(sound).connect(ear);ear.connect(ctx.destination)}catch{ear=null}}
// The lines of the last 60 songs played stay on this device, so a song you know shows its shape at once.
const saved=()=>{try{const l=JSON.parse(localStorage.getItem('zocial.lines'));return Array.isArray(l)?l:[]}catch{return[]}};
const kept=(s)=>{const l=saved().find((x)=>x?.[0]===s.url)?.[1];return Array.isArray(l)&&l.length===N?l.map((v)=>(v>0&&v<=1?v:0)):Array(N).fill(0)};
const lines=new Map(),line=(s)=>{if(!lines.has(s.url))lines.set(s.url,kept(s));return lines.get(s.url)};
export const tune={song:null,state:'idle',level:0,slow:false,
  view(s){const on=this.song===s;return{state:on?this.state:'idle',now:on?sound.currentTime:0,long:on&&Number.isFinite(sound.duration)?sound.duration:s.long,marks:line(s),level:this.level,slow:this.slow}},
  set(x){this.state=x;clearTimeout(this.wait);this.slow=false;if(x==='getting')this.wait=setTimeout(()=>{this.slow=true;this.paint()},5000);if(x!=='playing')this.level=0;this.paint();if(x==='playing')this.run()},
  paint(){document.querySelectorAll('.sp').forEach((b)=>b.song&&b.paint());bar()},
  press(s){if(this.song===s&&this.state==='playing')return sound.pause();if(this.song===s&&this.state==='getting')return this.stop();
    if(this.song===s&&this.state!=='failed'){if(this.state==='ended')sound.currentTime=0;return this.go(s)}
    sound.pause();this.song=s;changed(s);this.set('getting');listen(); // the browser only lets sound start right after a tap
    if(s.audio){sound.src=s.audio;return this.go(s)}
    fill(s).then((ok)=>{if(this.song!==s||this.state!=='getting')return;if(!ok)return this.set('failed');sound.src=s.audio;this.go(s)},()=>{if(this.song===s)this.set('failed')})},
  go(s){listen();sound.play().catch((e)=>{if(e.name!=='AbortError'&&this.song===s)this.set('failed')})},
  /** Quiet for a moment, such as when someone listens to a song before adding it. */
  rest(){if(this.state==='playing'||this.state==='getting')sound.pause()},
  seek(p){if(Number.isFinite(sound.duration)){sound.currentTime=p*sound.duration;this.paint()}},
  stop(){const s=this.song;this.song=null;sound.pause();sound.removeAttribute('src');sound.load();this.set('idle');if(s)this.paint()},
  run(){let last=0;const go=(t)=>{if(this.state!=='playing')return;requestAnimationFrame(go);if(t-last<(calm.matches?500:40))return;last=t;
    this.hear();
    this.paint()};requestAnimationFrame(go)},
  /** Measures how loud it is right now and keeps it in the line. */
  hear(){if(ear&&this.song&&!sound.seeking&&sound.duration){ear.getByteTimeDomainData(buf);let q=0;for(const v of buf)q+=((v-128)/128)**2;const r=Math.min(1,(Math.sqrt(q/buf.length)/.52)**1.5);this.level=this.level*.6+r*.4;const i=Math.min(N-1,Math.floor(sound.currentTime/sound.duration*N)),a=line(this.song);if(r>.01&&r>a[i])a[i]=+r.toFixed(2)}}};
sound.ontimeupdate=()=>{if(document.hidden&&tune.state==='playing')tune.hear()}; // the page draws nothing while it is out of sight, but the song goes on
const keep=()=>{const s=tune.song;if(s)try{localStorage.setItem('zocial.lines',JSON.stringify([[s.url,line(s)],...saved().filter((x)=>x?.[0]!==s.url)].slice(0,60)))}catch{}};
sound.onplaying=()=>tune.set('playing');sound.onwaiting=()=>tune.song&&tune.set('getting');sound.onpause=()=>{keep();if(tune.song&&!sound.ended)tune.set('paused')};sound.onended=()=>{keep();const s=tune.song;tune.set('ended');if(s)ended(s)};sound.onerror=()=>tune.song&&sound.hasAttribute('src')&&tune.set('failed');sound.onseeked=()=>tune.paint();

// The bar: it comes up only when the playing post is out of sight, and goes away when you are back at it.
let dock;const seen=new Set(),eye=new IntersectionObserver((l)=>{for(const e of l){if(e.isIntersecting)fill(e.target.song).catch(()=>{});if(e.intersectionRatio>.35)seen.add(e.target);else seen.delete(e.target);if(!e.target.isConnected)eye.unobserve(e.target)}bar()},{threshold:[0,.35,1],rootMargin:'0px'});
let home=()=>{};
/** Called when someone taps the bar and the post is on another page. */
export const onHome=(f)=>{home=f};
function bar(){const s=tune.song;if(!dock){if(!s)return;const img=el('img',{alt:''}),b=el('b'),sp=el('span'),k=el('button',{type:'button',className:'k',onclick:()=>tune.press(tune.song)}),x=el('button',{type:'button',className:'x','aria-label':'Stop and close',onclick:()=>tune.stop()},svg(P.x));
    const go=el('button',{type:'button',className:'go','aria-label':'Go to the post',onclick:()=>{const n=[...document.querySelectorAll('.sp')].find((x)=>x.song===tune.song);if(n)n.scrollIntoView({behavior:calm.matches?'auto':'smooth',block:'center'});else home(tune.song)}},b,sp);
    dock=el('div',{className:'keep',role:'region','aria-label':'Playing now'},el('i'),el('div',{className:'keep-r'},img,go,k,x));dock.p={img,b,sp,k};document.body.append(dock)}
  const up=!!s&&tune.state!=='ended'&&![...seen].some((n)=>n.song===s&&n.isConnected);dock.classList.toggle('up',up);document.body.classList.toggle('playing',up);if(!s)return;const{img,b,sp,k}=dock.p,go=tune.state==='playing'||tune.state==='getting';
  if(img.of!==s.cover){img.of=s.cover;if(s.cover)img.src=small(s.cover,120);else img.removeAttribute('src')}b.textContent=s.title;sp.textContent=tune.state==='getting'?'Getting the song':tune.state==='failed'?'It would not play':s.artist;
  if(k.is!==tune.state){k.is=tune.state;k.replaceChildren(svg(P[go?'pause':tune.state==='failed'?'again':'play']));k.setAttribute('aria-label',`${go?'Pause':'Play'} ${s.title}`)}
  dock.style.setProperty('--p',sound.duration?sound.currentTime/sound.duration:0)}
