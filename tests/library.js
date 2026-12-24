const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const storage = {done:{'1':'2026-01-01'}};
let interrupted = false;
let downloads = 0;
async function open() {
  const view = new JSDOM(fs.readFileSync('../extension/app.html'),{runScripts:'outside-only'}).window;
  let receive;
  view.chrome = {
    runtime:{id:'test',onMessage:{addListener(listener){receive = listener;}}},
    storage:{local:{get:async()=>structuredClone(storage),set:async data=>Object.assign(storage,structuredClone(data))}},
    permissions:{contains:async()=>true},
    tabs:{create:async()=>({id:1}),get:async()=>({status:'complete'}),remove:async()=>{},getCurrent:async()=>null},
    scripting:{executeScript:async ({args})=>{
      if (!args.length) return [{result:{title:'Sample',url:'https://x.com/x/status/3',blocks:['Body']}}];
      const items = ['1','2','3'].map(id=>({id,title:'Title '+id,url:'https://x.com/u/status/'+id}));
      const message = {token:args[0],items,scanned:2010};
      const sender = {id:'test',url:'https://x.com/i/bookmarks',frameId:0};
      assert.equal(receive(message,{...sender,origin:'https://example.org'},assert.fail),undefined);
      assert.equal(receive(message,{...sender,url:'https://example.org'},assert.fail),undefined);
      const reply = await new Promise(resolve=>receive(message,sender,resolve));
      assert.equal(reply.stop,false);
      return [{result:{scanned:2010}}];
    }},
    downloads:{download:async()=>++downloads,search:async()=>[{state:interrupted?'interrupted':'complete'}]}
  };
  Object.assign(view,{TextEncoder,Blob,URL});
  view.setTimeout = cb => cb();
  view.eval(['epub','page-scripts','app'].map(script=>fs.readFileSync('../extension/'+script+'.js','utf8')).join('\n'));
  await new Promise(resolve=>setImmediate(resolve));
  return id=>view.document.getElementById(id);
}
(async()=>{
  let ui = await open();
  await ui('scan').onclick();
  assert.equal(ui('list').children.length,2);
  ui = await open();
  assert.equal(ui('list').children.length,2);
  ui('history').click();
  assert.match(ui('list').textContent,/Title 1/);
  ui('new').click();
  interrupted = true;
  await ui('build').onclick();
  assert.equal(Object.keys(storage.done).length,1);
  interrupted = false;
  await ui('build').onclick();
  assert.equal(downloads,2);
  assert.equal(Object.keys(storage.done).length,3);
  ui = await open();
  assert.equal(ui('delivery').hidden,false);
  await ui('scan').onclick();
  assert.match(ui('list').textContent,/No new articles/);
  ui('history').click();
  assert.equal(ui('list').children.length,3);
  console.log('Library persistence, retry, combined export and rescan passed.');
})();
