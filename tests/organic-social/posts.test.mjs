import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../src/lib/marketing/organicPosts.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022}}).outputText;
const loaded = {exports:{}};
vm.runInNewContext(code, {module:loaded, exports:loaded.exports});
const {originalPosts} = loaded.exports;

function copy(id, props={}) {
  return {id, account_id:id, asset_id:'asset-'+id, platform:'facebook', format:'video', views:10,
    published_at:'2026-12-25T06:30:00Z', post_id:null, caption:null, duration_seconds:null, ...props};
}
const caption = 'Three simple exercises to do when you only have ten minutes to train';

test('one original across seven accounts, five platforms and repeated rows', () => {
  const rows = ['instagram','instagram','facebook','facebook','youtube','tiktok','linkedin']
    .map((platform,i) => copy('p'+i, {platform, post_id:'shared', views:i}));
  const result = originalPosts([...rows, rows[1], rows[6]]);
  assert.equal(result.length,1);
  assert.equal(result[0].inferred,false);
  assert.equal(result[0].rows.length,7);
  assert.equal(result[0].views,21);
  assert.deepEqual(Array.from(result[0].breakdown, x=>x.views),[1,5,4,5,6]);
});

test('shared assets and provider IDs are transitive and order independent', () => {
  const a = copy('a', {post_id:'one',title:'Editorial title'});
  const b = copy('b', {post_id:'two',asset_id:a.asset_id});
  const c = copy('c', {post_id:'two',published_at:'2026-12-21T10:00:00Z'});
  const [tile] = originalPosts([b,a,c]);
  assert.equal(tile.rows.length,3);
  assert.equal(tile.published,c.published_at);
  assert.equal(tile.title,a.title);
  assert.equal(tile.inferred,false);
  assert.deepEqual(tile,originalPosts([c,b,a])[0]);
});

test('missing measurements, measured zeros and unpublished platforms stay distinct', () => {
  const a=copy('a',{views:0,post_id:'shared'}), b=copy('b',{views:null,post_id:'shared'});
  const [tile]=originalPosts([a,b]);
  assert.equal(tile.views,0);
  assert.equal(tile.partial,true);
  assert.equal(tile.breakdown[0].views,null);
  assert.equal(tile.breakdown[0].copies.length,0);
  assert.equal(tile.breakdown[1].partial,true);
  assert.equal(originalPosts([b])[0].views,null);
  assert.equal(originalPosts([a])[0].partial,false);
});

test('caption variants, YouTube title and a delayed cross-post with matching runtime', () => {
  const ig=copy('ig',{caption:caption+'! #training',platform:'instagram',format:'reel',duration_seconds:42});
  const yt=copy('yt',{caption:'Quick workout\n\n'+caption+' today',platform:'youtube',duration_seconds:43,published_at:'2026-12-09T09:00:00Z'});
  const [tile]=originalPosts([ig,yt]);
  assert.equal(tile.inferred,true);
  assert.equal(tile.views,20);
  assert.equal(tile.title,'Quick workout');
  assert.equal(tile.published,yt.published_at);
  assert.equal(originalPosts([ig,{...yt,duration_seconds:53}]).length,2);
  assert.equal(originalPosts([ig,{...yt,published_at:'2026-09-01T09:00:00Z'}]).length,2);
});

test('unrelated, undated, repeated or ambiguous copies stay separate', () => {
  const a=copy('a',{caption});
  for (const other of [{caption:null},{published_at:null},{account_id:'a'},{format:'image'},{format:'story'},{caption:'See you there!'}]) {
    assert.equal(originalPosts([a,copy('b',{caption,...other})]).length,2);
  }
  assert.equal(originalPosts([copy('x'),copy('y')]).length,2);
  assert.equal(originalPosts([a,copy('b',{caption,account_id:'a'}),copy('c',{caption})]).length,3);
  assert.equal(originalPosts([copy('a',{caption,format:'story'}),copy('b',{caption,format:'story'})]).length,2);
  assert.equal(originalPosts([copy('a',{caption:'See you there!'}),copy('b',{caption:'See you there!'})]).length,2);
});

test('short matching captions require near-simultaneous Meta copies',()=>{
  const a=copy('a',{caption:'10 days to go …'});
  const b=copy('b',{platform:'instagram',format:'reel',caption:a.caption,published_at:'2026-12-25T06:30:15Z'});
  assert.equal(originalPosts([a,b]).length,1);
  assert.equal(originalPosts([a,{...b,caption:'13 days to go …'}]).length,2);
  assert.equal(originalPosts([a,{...b,published_at:'2026-12-25T06:31:00Z'}]).length,2);
  assert.equal(originalPosts([a,{...b,platform:'tiktok'}]).length,2);
});

test('a reviewed link survives an edited upload title without joining other uploads',()=>{
  const a=copy('a',{platform:'instagram',format:'reel',views:7});
  const b=copy('b',{platform:'youtube',caption:'Different video title',reviewed_original_id:'a',views:14});
  const tiles=originalPosts([b,a,copy('c',{caption:b.caption})]);
  assert.equal(tiles.length,2);
  assert.equal(tiles.find(t=>t.rows.length===2).views,21);
  assert.equal(originalPosts([b])[0].views,14);
});

async function loadOverview(React) {
  const jsx=await import('react/jsx-runtime');
  const imports={
    react:React,'react/jsx-runtime':jsx,
    '../../../lib/marketing/navigation':{useMarketingNavigation:()=>({navigation:{socialPost:''}})},
    '../../../lib/marketing/organicPosts':loaded.exports,
    '../../../lib/marketing/organic':{syncLabel:()=> 'Synced',safePublicationUrl:url=>url?.startsWith('https://') ? url : null},
  };
  const component=readFileSync(new URL('../../src/app/admin/marketing/PostOverview.tsx',import.meta.url),'utf8');
  const code=ts.transpileModule(component+'\nexport { Preview };',{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
  const out={exports:{}};
  vm.runInNewContext(code,{module:out,exports:out.exports,URL,require:name=>imports[name]??assert.fail(name)});
  return out.exports;
}

test('a decoded YouTube placeholder, expired links, videos and broken images fall through within one post',async()=>{
  const state=[];
  let cursor=0;
  const {Preview}=await loadOverview({useState(initial){
    const i=cursor++;
    if(!(i in state))state[i]=initial;
    return [state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];
  }});
  const urls=['https://media.example/clip.MP4?sig=abc','https://cdn.example/expired.jpg?oe=60000000',
    'https://cdn.example/expired.jpg?x-expires=100','https://cdn.example/placeholder.jpg',
    'https://cdn.example/broken.jpg','https://cdn.example/broken.jpg','https://cdn.example/real.jpg',
    'https://i.ytimg.com/vi/example/maxresdefault.jpg'];
  const post={rows:urls.map(thumbnail_url=>({thumbnail_url})),views:0};
  const render=()=>{cursor=0;return Preview({post}).props.children[0];};
  const youtube=render();
  assert.equal(youtube.props.src,urls.at(-1));
  youtube.props.onLoad({currentTarget:{naturalWidth:120,naturalHeight:90}});
  const broken=render();
  assert.equal(broken.props.src,urls[4]);
  broken.props.onError();
  const real=render();
  assert.equal(real.props.src,urls[6]);
  real.props.onLoad({currentTarget:{naturalWidth:720,naturalHeight:1280}});
  assert.equal(render().props.style.opacity,1);
  real.props.onError();
  assert.equal(render().props.children,'No preview available');
});

test('each post lists seven accounts, including a missing copy and a measured zero',async()=>{
  const React=await import('react');
  const {renderToStaticMarkup}=await import('react-dom/server');
  const {default:Overview}=await loadOverview(React);
  const accounts=['instagram','instagram','facebook','facebook','youtube','tiktok','linkedin'].map((platform,i)=>({
    id:String(i),platform,name:'Channel '+i,status:'connected',enabled:true,last_success_at:'2026-12-25T06:30:00Z'
  }));
  const publications=accounts.slice(0,6).map((a,i)=>copy(a.id,{platform:a.platform,post_id:'shared',views:i}));
  const render=channels=>renderToStaticMarkup(React.createElement(Overview,{accounts:channels,publications}));
  const html=render(accounts);
  assert.equal((html.match(/aria-label="[^"]+ · Channel /g)??[]).length,7);
  accounts.forEach((a,i)=>assert.ok(html.includes(' · '+a.name+' · '+(i<6?i+' views':'No publication'))));
  assert.match(html,/>15<\/strong>/);
  assert.match(render(accounts.slice(0,6)),/catalogue is incomplete/);
});

test('05:47 Dubai regression — eight publications, seven accounts, one persistent original', () => {
  const platforms=['instagram','instagram','facebook','facebook','tiktok','youtube','linkedin'];
  const accounts=platforms.map((platform,i)=>({id:String(i),platform,native_id:['29533798776300357','40900438689571846','1707175889553037','116163783456917'][i]??String(i)}));
  const ids=['18124962946968876','18103925627118351','1707175889553037_2110840363402978',
    '116163783456917_1654436976483906','7725421980068941095','0td6xOVUPDM',
    'urn:li:ugcPost:7544357350388719616','116163783456917_1654496439811293'];
  const rows=[487,20,8,259,198,172,6,218].map((views,i)=>{
    const account=accounts[i===7?3:i];
    return copy('row-'+i,{original_content_id:'original',account_id:account.id,platform:account.platform,
      native_id:ids[i],post_id:[0,1,3].includes(i)?null:'batch',views,
      permalink:i===3?'https://www.facebook.com/reel/1229327136195415/':
        i===7?'https://www.facebook.com/reel/4661573887429950/':null,
      source_as_of:'2027-01-01T01:22:47Z'});
  });
  for(const page of [rows,[...rows].reverse(),[...rows,{...rows[3],id:'another-import'},
    {...rows[3],views:251,source_as_of:'2026-12-31T19:03:52Z'}]]){
    const cards=originalPosts(page);
    assert.equal(cards.length,1);
    const [card]=cards;
    assert.equal(card.rows.length,8);
    assert.equal(card.id,'original');
    assert.equal(card.views,1368);
    const detail=loaded.exports.accountBreakdown(card,[...accounts].reverse());
    assert.equal(detail.length,7);
    assert.equal(detail[3].views,477);
    assert.equal(new Set(detail[3].copies.map(r=>r.permalink)).size,2);
    assert.equal(detail.reduce((total,a)=>total+a.views,0),card.views);
  }
});

test('a later valid observation can decrease the count, and an unavailable attempt cannot erase it',()=>{
  const row=copy('p',{account_id:'page',native_id:'native',views:28,source_as_of:'2026-12-30T01:00Z'});
  const corrected={...row,id:'dup',views:12,source_as_of:'2026-12-31T01:00Z'};
  const pending={...row,views:null,observed_at:'2027-01-01T02:00Z',source_as_of:null};
  for(const page of [[corrected,row,pending],[pending,corrected,row]]) {
    assert.equal(originalPosts(page)[0].views,12);
    assert.equal(originalPosts([...page,{...corrected,views:0,observed_at:'2027-01-01T02:30Z'}])[0].views,0);
  }
  const accounts=originalPosts([row,{...corrected,account_id:'other'}]);
  assert.equal(accounts.length,1);
  assert.equal(accounts[0].rows.length,2);
  assert.equal(accounts[0].views,40);
  assert.equal(originalPosts([{...row,views:-1}])[0].views,null);
});

test('authoritative originals survive caption edits and delayed imports without weak bridges',()=>{
  const a=copy('a',{original_content_id:'first',post_id:'batch-1',caption,duration_seconds:39});
  const b=copy('b',{original_content_id:'first',post_id:'batch-2',caption:'A different title',
    duration_seconds:39.55,published_at:'2025-10-01T02:00:00Z'});
  const other=copy('c',{original_content_id:'second',post_id:'batch-1',caption,duration_seconds:39});
  assert.equal(originalPosts([a])[0].id,'first');
  const result=originalPosts([b,other,a]);
  assert.equal(result.length,2);
  assert.equal(result.find(r=>r.id==='first').views,20);
  assert.equal(result.find(r=>r.id==='second').views,10);
});

test('an older catalogue can bridge a direct cross-post and a separate batch on the same Page',()=>{
  const text=caption+' during a long work day without the gym, travelling, or any equipment at all';
  const rows=[
    copy('direct',{platform:'instagram',format:'reel',caption:text,duration_seconds:39}),
    copy('cross',{account_id:'page',caption:text}),
    copy('video',{platform:'tiktok',post_id:'feed',caption:text,duration_seconds:39.5}),
    copy('scheduled',{account_id:'page',post_id:'feed',caption:text}),
    copy('brand',{platform:'instagram',format:'reel',caption:text,duration_seconds:39}),
  ].map((row,i)=>({...row,published_at:new Date(Date.parse(row.published_at)+(i<2?0:3600000)+i*1000).toISOString()}));
  const groups=originalPosts(rows.reverse());
  assert.equal(groups.length,1);
  assert.equal(groups[0].rows.filter(r=>r.account_id==='page').length,2);
  assert.equal(groups[0].views,50);
});
